// AZPR's part in OpenCode's terminal UI: a panel beside the conversation, and the dialogs of /pr-setup.
//
// Its upper part lists the sessions of the run under way or last ended, each a row that opens
// that session when it is clicked; its lower part shows the newest report or comment preview as
// rendered Markdown. A run that starts, and a report or preview that arrives, opens the panel in
// the session on screen and leaves the keyboard with the prompt; with the setting
// terminalPanel: manual it opens only with /pr-panel, its one command.
//
// The panel reads AZPR's own notices in the conversation, the report queued to a review session, and
// the sessions' `metadata.azpr` (src/tui-model.mjs works out what to show). It reads no settings file:
// the server part writes that setting into the metadata of its notices. After a review or a comment
// preview, and while a run is under way, it lists what can be done next in one row at its foot, picked
// instead of typed: each sends the command a person would type (/pr-comment, a review's own command with
// `--since` for the next round, or /pr-stop for the run under way), to the session on screen, after asking
// what is needed (src/tui-actions.mjs). It sends nothing by itself, and never a prompt.
//
// The dialogs of /pr-setup ask for AZPR's settings (src/tui-setup.mjs says what and in which order) and
// hand every answer to the server part over the plugin's RPC. They read and write no file and make no
// request to Azure DevOps; a token is typed into a field that shows nothing of it, and is kept nowhere.
//
// OpenCode loads this file as it is and compiles its JSX itself (Solid's universal renderer from
// @opentui/solid), also where it installed the package: nothing is built for it, in the repository or at
// installation. The tests compile it the same way in memory (tests/tui-view.test.mjs).
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import { MouseButton, SyntaxStyle, TextAttributes } from "@opentui/core"
import { PANEL, buildPanel, conversationOf, createReader, opensPanel, toneOf } from "./tui-model.mjs"
import { actionRows, createActions } from "./tui-actions.mjs"
import { SETUP_RPC, createSetup, isSetupNotice } from "./tui-setup.mjs"

// Short enough for one line of a toast, which the host wraps at about fifty characters.
const READY = "AZPR: report or preview ready. /pr-panel shows it."
// How long after the pointer last moved with the button down the release of that button is still a click (see
// `hold`).
const MOVED_MS = 1000

/** The first of these theme tokens that this OpenCode defines; their names have changed between releases. */
const token = (theme, ...paths) => {
  for (const path of paths) {
    const value = path.split(".").reduce((node, name) => node?.[name], theme)
    if (value !== undefined) return value
  }
}
const colors = (theme) => {
  const base = token(theme, "text.base", "text.default")
  const muted = token(theme, "text.muted", "text.subdued") ?? base
  return {
    base,
    muted,
    rule: token(theme, "border.base", "border.default") ?? muted,
    running: token(theme, "text.feedback.info.base") ?? base,
    failed: token(theme, "text.feedback.error.base") ?? base,
    done: token(theme, "text.feedback.success.base") ?? base,
    link: token(theme, "markdown.link") ?? base,
    text: token(theme, "markdown.text") ?? base,
    surface: token(theme, "background.raised.base"),
    ground: token(theme, "background.base"),
    hover: token(theme, "background.raised.high"),
  }
}
// OpenCode's own views scroll three rows a notch of the wheel unless a person set another speed in the TUI's
// configuration, which a plugin cannot read; OpenTUI's default for a scroll box is one.
const WHEEL = { tick: () => 3, reset: () => {} }

/** Markdown colors from the theme's own tokens, for the renderer of this TUI. */
function markdownStyle(context) {
  const theme = context.theme
  const base = token(theme, "text.base", "text.default")
  const of = (name) => token(theme, `markdown.${name}`) ?? base
  const styles = {
    default: { fg: of("text") },
    "markup.heading": { fg: of("heading"), bold: true },
    "markup.strong": { fg: of("strong"), bold: true },
    "markup.bold": { fg: of("strong"), bold: true },
    "markup.italic": { fg: of("emphasis"), italic: true },
    "markup.strikethrough": { fg: token(theme, "text.muted", "text.subdued") ?? base, dim: true },
    "markup.raw": { fg: of("code") },
    "markup.raw.inline": { fg: of("code") },
    "markup.raw.block": { fg: of("codeBlock") },
    "markup.link": { fg: of("link"), underline: true },
    "markup.link.label": { fg: of("linkText"), underline: true },
    "markup.link.url": { fg: of("link"), underline: true },
    "markup.list": { fg: of("listItem") },
    "markup.quote": { fg: of("blockQuote"), italic: true },
  }
  for (const level of [1, 2, 3, 4, 5, 6]) styles[`markup.heading.${level}`] = { fg: of("heading"), bold: true }
  return SyntaxStyle.fromStyles(styles, context.renderer.nativeScene)
}

/**
 * Whether the release of a mouse button is a click: the left button, and not the end of a selection. A
 * selection of text that is dragged across the panel ends where the button is released, and OpenTUI sends that
 * release to whatever lies under the pointer, marked as dragging: it picks nothing.
 */
const clicked = (event) => event.button === MouseButton.LEFT && !event.isDragging
/** Whether the pointer of a mouse event is within a rectangle of the screen; true where the host does not say. */
const within = (at, event) => {
  if (!at || ![event.x, event.y, at.x, at.y, at.width, at.height].every(Number.isFinite)) return true
  return event.x >= at.x && event.x < at.x + at.width && event.y >= at.y && event.y < at.y + at.height
}
/**
 * Whether the pointer of a mouse event is over the element whose handler runs. OpenTUI sends the release of a
 * button that was dragged away to the element it was pressed on, wherever the pointer is by then: a step that
 * was pressed and then left is not picked. A press is asked the same: OpenTUI 0.8 (OpenCode 2.3.x) can send a
 * press made while a drag is held, also one whose release was lost long ago, to the element the drag began on,
 * wherever the pointer is. Such a press is none of the element's, and it is stopped there all the same: the host
 * would give the panel the keyboard for a press made on the bar or on the conversation. True where the host does
 * not say where either of them is.
 */
const inside = (event) => within(event.currentTarget, event)
/**
 * What one clickable thing keeps to tell a release the host made up from a real one. OpenTUI 0.9 (OpenCode 2.4.0
 * and later) ends a drag whose release it never saw, as when the window lost the pointer with the button down,
 * at the next press of the button: wherever and whenever that press is, the element that was pressed is first
 * sent a release at the place of the pointer's last movement, which can be on that element, and no field of
 * that release tells it from a real one. Time does: a real release follows the last movement at once. So a
 * release that comes more than a moment after the pointer last moved, with the button that was pressed on this
 * element still down, is no click. Without a movement the host makes none up, so a button held still for any
 * time is a click as before, and a press of the element begins anew. Only a press of the left button does: the
 * host ends the lost gesture at the next left press, so another button must not forget the movement. And only a
 * movement with the left button counts: the host sends a drag with another button to whatever is under the
 * pointer, which can be the element a lost gesture still holds, and that is no movement of the gesture.
 *
 * Two clocks say how long that was, and a release is a click only where both call it a moment: the time of day
 * can be set back, and the steady clock may stand still while the machine sleeps. A click that is refused can be
 * made again; one that is made up cannot be taken back. The moment is measured where this process handles the
 * two events, which is all it knows of them: an event carries no time of its own. Where the terminal's input
 * waited meanwhile (the process was stopped, or busy for that long), a made-up release that is handled right
 * after its movement is still taken for a click.
 */
const hold = () => {
  let moved
  return {
    down: () => {
      moved = undefined
    },
    drag: (event) => {
      if (event?.button === MouseButton.LEFT) moved = { day: Date.now(), steady: performance.now() }
    },
    madeUp: () => {
      if (!moved) return false
      const day = Date.now() - moved.day
      const steady = performance.now() - moved.steady
      return !(day >= 0 && day <= MOVED_MS && steady >= 0 && steady <= MOVED_MS)
    },
  }
}

// The width of the state word that begins a session's row, so that what the sessions are starts in one column.
const STATE_WIDTH = 8

/**
 * A session's row, which opens that session when it is clicked. It is clicked like a step (see `Button`): pressed
 * and let go on this row in one gesture, with the pointer still on it, so that a drag that ends here from another
 * row, a step or the scroll bar opens nothing, and nor does one that starts here and ends elsewhere. The row is in
 * the scroll area, which shows a part of it only (`shown`): the wheel can move it out of sight while the button is
 * held, and the pointer over the header where it went is not on it. What does not fit in the row's width is cut
 * there, so that the right margin, which the scroll bar covers, stays blank.
 */
function Row(props) {
  const [hover, setHover] = createSignal(false)
  const held = hold()
  const over = (event) => inside(event) && props.shown(event)
  // One solid dot for every state. The state comes first, in the dot's colour, and then what the session is:
  // a name such as "Review (reviewer 1 of 2, part 3 of 7)" was read as a result when the state came last, dim.
  const mark = () => props.colors[toneOf(props.row.state)]
  return (
    <box
      flexDirection="row"
      gap={1}
      overflow="hidden"
      backgroundColor={hover() ? props.colors.hover : undefined}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseDown={(event) => {
        if (event.button !== MouseButton.LEFT) return props.forget()
        event.stopPropagation()
        if (!over(event)) return props.forget()
        held.down()
        props.press()
      }}
      onMouseDrag={held.drag}
      onMouseUp={(event) => {
        if (!clicked(event) || held.madeUp()) return props.forget()
        event.stopPropagation()
        props.lift(over(event))
      }}
    >
      <text fg={mark()} flexShrink={0} selectable={false}>
        ●
      </text>
      <text fg={mark()} flexShrink={0} selectable={false}>
        {props.row.state.padEnd(STATE_WIDTH)}
      </text>
      <text fg={props.colors.base} flexShrink={0} selectable={false}>
        {props.row.label}
        {props.row.report ? " (report)" : ""}
      </text>
      <Show when={props.wide}>
        <text fg={props.colors.link} attributes={TextAttributes.UNDERLINE} wrapMode="none" selectable={false}>
          {props.row.id}
        </text>
      </Show>
    </box>
  )
}

/**
 * One thing that can be done next, in the row at the panel's foot: its key and a word or two. It is clicked,
 * or picked with the key while the panel has the keyboard, which is when the key has its colour: a key that
 * would only type a letter into the prompt is drawn dim.
 * A click on it is a button pressed, not the keyboard asked for. The host gives a panel the keyboard on mouse
 * down, so that is stopped here: what is typed next still goes to the prompt. The press and its release are
 * handed on separately, since a click is both, on one step of one offer; any other press or release here ends
 * what was pressed (`forget`), as it does anywhere else in the panel, and so does a release the host made up
 * (`hold`).
 */
function Button(props) {
  const [hover, setHover] = createSignal(false)
  const held = hold()
  return (
    <box
      flexDirection="row"
      flexShrink={0}
      gap={1}
      backgroundColor={hover() ? props.colors.hover : undefined}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseDown={(event) => {
        if (event.button !== MouseButton.LEFT) return props.forget()
        event.stopPropagation()
        if (!inside(event)) return props.forget()
        held.down()
        props.press(props.item.id)
      }}
      onMouseDrag={held.drag}
      onMouseUp={(event) => {
        if (!clicked(event) || held.madeUp()) return props.forget()
        event.stopPropagation()
        props.lift(props.item.id, inside(event))
      }}
    >
      <text fg={props.live ? props.colors.link : props.colors.muted} flexShrink={0} selectable={false}>
        {`[${props.item.key}]`}
      </text>
      <text fg={props.item.primary ? props.colors.base : props.colors.text} attributes={props.item.primary ? TextAttributes.BOLD : 0} flexShrink={0} selectable={false}>
        {props.item.label}
      </text>
    </box>
  )
}

function Panel(props) {
  const context = props.context
  const state = props.state
  const model = createMemo(() => buildPanel(state.source, props.panel.sessionID, { known: state.known(), read: state.read(), titles: state.titles }))
  const palette = createMemo(() => colors(context.theme))
  let scroll

  // The style follows the theme; a style no longer drawn is destroyed once the renderer is idle.
  const release = (style) =>
    Promise.resolve(context.renderer.idle?.())
      .catch(() => undefined)
      .finally(() => style.destroy?.())
  const syntax = createMemo((previous) => {
    const next = markdownStyle(context)
    if (previous) release(previous)
    return next
  })
  onCleanup(() => release(syntax()))

  const close = () => {
    forget()
    state.dismiss(props.panel.sessionID)
    props.panel.close()
  }
  const open = (sessionID) => {
    forget()
    context.ui.router.navigate({ type: "session", sessionID })
  }
  // What a notice offers next (a review or a preview its steps, a run under way that it can be stopped), where
  // this host lets the panel send a command; picking one asks first.
  const offered = createMemo(() => (state.actions ? actionRows(model().next) : []))
  const offers = (id) => offered().some((item) => item.id === id)
  // Steps are keyed by their name, so a step keeps its element, and with it its place and its hover, while the
  // list is worked out again, which every notice and every answer of the server causes. A step that was drawn
  // anew is, until the next frame, not where the renderer looks for what lies under the pointer: a press or a
  // release in that moment would go nowhere, and the click would be lost. While a run is under way, the
  // moments are many.
  const steps = createMemo(() => offered().map((item) => item.id), [], { equals: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]) })
  const step = (id) => offered().find((item) => item.id === id) ?? { id, key: "", label: "" }
  let drawn = true
  onCleanup(() => (drawn = false))
  const act = (id) => {
    const next = model().next
    if (!next || !offers(id)) return
    const sessionID = props.panel.sessionID
    // A dialog can stay open for any time. Its answer counts only while this panel still shows that notice's
    // offer in that session: not for a preview planned again meanwhile, for another session on screen, or
    // once the panel was closed.
    const still = () => drawn && mine() && props.panel.sessionID === sessionID && model().next?.offer === next.offer
    void state.actions.run(id, next, sessionID, still)
  }
  // A click is the left button pressed and let go on the same step of the same offer, with the pointer on it both
  // times. A preview can be planned again while the button is held, and the row then shows the steps of another
  // notice: the release would act on what was not pressed, so it picks nothing. Nor does a release whose press
  // was elsewhere (also one OpenTUI 0.8 hands to the step that held a lost drag), or one after the pointer left
  // the step. A press is one gesture's: whatever the panel sees
  // of another press or release (on a step, a session's row, `close`, the scroll bar or anywhere in it) ends
  // what was pressed, so that a gesture that was given up does not make a later release a click. A session's
  // row and `close` are clicked the same way, each pressed as a thing of its own (`row <session>`, `close`).
  // OpenTUI sends the release of a drag to what was pressed and then to what lies under the pointer, unmarked:
  // without this rule a drag that ends on `close` would close the panel, and one from a row to another would
  // open both sessions.
  let pressed
  const press = (id) => {
    pressed = { id, offer: model().next?.offer }
  }
  const forget = () => {
    pressed = undefined
  }
  // Whether a release ends a click on `id`: pressed in this gesture and let go with the pointer still on it. The
  // release ends the press either way.
  const lifted = (id, over) => {
    const was = pressed
    pressed = undefined
    return over && was?.id === id ? was : undefined
  }
  const lift = (id, over) => {
    const was = lifted(id, over)
    if (was && was.offer !== undefined && was.offer === model().next?.offer) act(id)
  }
  // What tells a release the host made up for `close` from a real one (see `hold`).
  const closing = hold()
  // Whether the pointer is where the scroll area shows its content: a session's row out of sight is not under it.
  const shown = (event) => within(scroll?.viewport, event)

  // The host gives the keyboard to a panel that opens, and has no way to open one without it. AZPR is
  // driven by commands, so the panel hands the keyboard back to the prompt: the next command can be typed
  // while the report is on screen, and a click in the panel (or the host's "Focus right pane") gives it
  // the keyboard. A terminal too narrow for two panes shows the panel alone, with no prompt to return to.
  // A panel that opened by itself must never be left with the keyboard: where it cannot hand it back, it
  // closes again, and says that something is ready when a notice opened it.
  // The two steps below run a moment after the panel mounted. By then the host may show another plugin's panel in
  // this place, or another session: each step acts only while this panel is the one open here, and none outlives it.
  const timers = new Set()
  const mine = () => {
    const current = context.ui.panel.current()
    return current?.name === PANEL && current.sessionID === props.panel.sessionID
  }
  const later = (step, delay) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      if (mine()) step()
    }, delay)
    timers.add(timer)
  }
  onCleanup(() => {
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
  })
  onMount(() => {
    const unasked = state.takeUnasked()
    const withdraw = () => {
      state.dismiss(props.panel.sessionID)
      props.panel.close()
      if (unasked === "notice") context.ui.toast.show({ message: READY, variant: "info" })
    }
    if (props.panel.presentation === "fullscreen") return unasked ? withdraw() : undefined
    later(() => {
      context.keymap.dispatch("pane.focus.left")
      if (unasked) later(() => props.panel.focused && withdraw(), 50)
    }, 0)
  })

  // Sessions the host has not loaded here: a run's sessions after a TUI restart, the conversation of one of them.
  createEffect(() => {
    for (const sessionID of model().needs) void state.lookup(sessionID)
  })
  // The report of a review waits in its session's inbox; in one of AZPR's own sessions the notices are in the
  // conversation's. The model names an inbox only once the session proved to be this conversation's.
  createEffect(() => {
    const inbox = model().inbox
    if (inbox) state.readInbox(inbox.sessionID, inbox.token, true)
    const notices = model().notices
    if (notices) state.readInbox(notices.sessionID, notices.token, false)
  })

  // Another document (a preview planned again, a report after a preview) is read from its beginning, wherever
  // the one before it was left.
  let shownBefore
  createEffect(() => {
    const markdown = model().markdown
    if (!markdown) return
    if (shownBefore !== undefined && markdown !== shownBefore) scroll?.scrollTo(0)
    shownBefore = markdown
  })

  // Active only while the panel has the keyboard; the IDs let a user bind other keys in the TUI's configuration.
  const page = () => Math.max(4, (scroll?.viewport?.height ?? scroll?.height ?? 10) - 2)
  context.keymap.layer(() => ({
    commands: [
      { id: "azpr.panel.close", title: "Close the AZPR panel", group: "AZPR", bind: "escape,q", run: close },
      { id: "azpr.panel.up", title: "AZPR panel: scroll up", group: "AZPR", bind: "up,k", run: () => scroll?.scrollBy(-1) },
      { id: "azpr.panel.down", title: "AZPR panel: scroll down", group: "AZPR", bind: "down,j", run: () => scroll?.scrollBy(1) },
      { id: "azpr.panel.page.up", title: "AZPR panel: page up", group: "AZPR", bind: "pageup", run: () => scroll?.scrollBy(-page()) },
      { id: "azpr.panel.page.down", title: "AZPR panel: page down", group: "AZPR", bind: "pagedown", run: () => scroll?.scrollBy(page()) },
      { id: "azpr.panel.top", title: "AZPR panel: go to the top", group: "AZPR", bind: "home", run: () => scroll?.scrollTo(0) },
      { id: "azpr.panel.bottom", title: "AZPR panel: go to the end", group: "AZPR", bind: "end", run: () => scroll?.scrollTo(scroll.scrollHeight) },
      // What a review, a preview or a run under way offers; each is there only while the panel lists it.
      { id: "azpr.panel.plan", title: "AZPR panel: preview the comments", group: "AZPR", bind: "c", enabled: () => offers("plan"), run: () => act("plan") },
      { id: "azpr.panel.publish", title: "AZPR panel: post the previewed comments", group: "AZPR", bind: "p", enabled: () => offers("publish"), run: () => act("publish") },
      { id: "azpr.panel.adjust", title: "AZPR panel: leave findings out or change a level", group: "AZPR", bind: "a", enabled: () => offers("adjust"), run: () => act("adjust") },
      { id: "azpr.panel.reset", title: "AZPR panel: reset your adjustments", group: "AZPR", bind: "u", enabled: () => offers("reset"), run: () => act("reset") },
      { id: "azpr.panel.again", title: "AZPR panel: review the new commits", group: "AZPR", bind: "r", enabled: () => offers("again"), run: () => act("again") },
      { id: "azpr.panel.stop", title: "AZPR panel: stop the run under way", group: "AZPR", bind: "s", enabled: () => offers("stop"), run: () => act("stop") },
    ],
  }))

  // The run that ended last without a report, where the panel went back to what was there before it: said over that,
  // so that nobody takes it for the result of the run they just started.
  const passedOver = () => {
    const last = model().passedOver
    return last && `Run ${last.run} ended without a report (${last.status}): see its receipt. Below is what was here before.`
  }
  // A run with a receipt has ended: one that was stopped, or failed before it had anything to show, is not
  // waited for, so the panel does not say "yet" of it.
  const ended = () => Boolean(model().status) && model().status !== "RUNNING"
  // Rows are keyed by session, so a row keeps its place and its hover while the list is worked out again.
  const ids = createMemo(() => model().rows.map((row) => row.id), [], { equals: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]) })
  const row = (id) => model().rows.find((item) => item.id === id) ?? { id, label: "", state: "", report: false }

  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} onMouseDown={forget} onMouseUp={forget}>
      {/* The right margin is the header's, the progress line's and the content's own, not this column's: the scroll
          bar is drawn over the content's margin, in the panel's last column. */}
      <box flexDirection="column" flexGrow={1} minHeight={0} paddingLeft={2} paddingTop={1}>
        <box flexDirection="row" flexShrink={0} paddingRight={2}>
          <text fg={palette().base} flexShrink={0}>
            <b>AZPR</b>
            <Show when={model().run}>
              <span> {model().run}</span>
            </Show>
            <Show when={model().status}>
              <span style={{ fg: palette().muted }}> · {model().status}</span>
            </Show>
          </text>
          <box flexGrow={1} />
          <text
            fg={palette().muted}
            flexShrink={0}
            selectable={false}
            onMouseDown={(event) => {
              if (event.button !== MouseButton.LEFT) return forget()
              event.stopPropagation()
              if (!inside(event)) return forget()
              closing.down()
              press("close")
            }}
            onMouseDrag={closing.drag}
            onMouseUp={(event) => {
              if (!clicked(event) || closing.madeUp()) return forget()
              event.stopPropagation()
              if (lifted("close", inside(event))) close()
            }}
          >
            close
          </text>
        </box>
        <Show when={model().progress}>
          <text fg={palette().muted} flexShrink={0} paddingRight={2}>
            {model().progress}
          </text>
        </Show>
        <Show when={passedOver()}>
          <text fg={palette().base} flexShrink={0} paddingRight={2}>
            {passedOver()}
          </text>
        </Show>
        {/* One empty row stays under the header: the text that scrolls below never touches it. */}
        <box height={1} flexShrink={0} />
        {/* OpenTUI's own scroll bar, shown while the content is taller than the view: one column over the content's
            right margin, so no text moves when it appears, on the ground the host draws the panel on (raised beside
            the conversation, the base background full screen), so that only its thumb shows. A press on the bar is
            stopped by OpenTUI before it reaches the panel, which keeps the keyboard where it was; the bar's own
            press and release still end what was pressed, since these handlers run before OpenTUI's. */}
        <scrollbox
          ref={(element) => (scroll = element)}
          flexGrow={1}
          minHeight={0}
          scrollAcceleration={WHEEL}
          onMouseDown={forget}
          onMouseUp={forget}
          verticalScrollbarOptions={{
            position: "absolute",
            trackOptions: { foregroundColor: palette().muted, backgroundColor: props.panel.presentation === "panel" ? palette().surface : palette().ground },
          }}
          contentOptions={{ minHeight: 0, paddingRight: 2 }}
        >
          <Show when={ids().length > 0 || model().deleted > 0}>
            <box flexDirection="column" flexShrink={0} paddingBottom={1}>
              <Show when={ids().length > 0}>
                <text fg={palette().muted} selectable={false}>
                  Sessions (click one to open it)
                </text>
              </Show>
              <For each={ids()}>
                {(id) => (
                  <Row
                    row={row(id)}
                    colors={palette()}
                    wide={props.panel.width >= 64}
                    shown={shown}
                    press={() => press(`row ${id}`)}
                    lift={(over) => lifted(`row ${id}`, over) && open(id)}
                    forget={forget}
                  />
                )}
              </For>
              <Show when={model().deleted > 0}>
                <text fg={palette().muted}>{model().deleted} session(s) were deleted when their run ended.</text>
              </Show>
            </box>
          </Show>
          <Show
            when={model().markdown}
            fallback={
              <text fg={palette().muted}>
                {model().loading
                  ? "Loading the report…"
                  : model().inbox
                    ? "The report is in its session: open it above."
                    : model().run
                      ? ended()
                        ? "This run has no report or preview to show here: see its receipt."
                        : "No report or preview yet."
                      : "No AZPR run in this conversation yet."}
              </text>
            }
          >
            <Show when={model().documentHead}>
              <text fg={palette().muted} flexShrink={0} paddingBottom={1}>
                {model().documentHead}
              </text>
            </Show>
            {/* A table wider than the panel keeps a column that is narrower than an even share at its width and
                narrows the wide ones (OpenTUI's balanced fitter): the default narrows every column, which beside
                the conversation broke "Severity" and "🟡 medium" over two rows. */}
            <markdown syntaxStyle={syntax()} content={model().markdown} conceal tableOptions={{ style: "grid", cellPaddingX: 1, columnFitter: "balanced" }} fg={palette().text} bg={palette().surface} />
          </Show>
        </scrollbox>
      </box>
      {/* What can be done next belongs to what is read above it: on the same ground, under a line that crosses
          the panel, and in its place while the text scrolls. It is where reading ends, and beside the
          conversation it is level with the host's status bar (the row under it is empty there as well), with
          the line level with the lower edge of the prompt. Keys and labels that do not fit in one row go on
          to the next one together. */}
      <Show when={steps().length > 0}>
        <box flexDirection="column" flexShrink={0}>
          <box height={1} flexShrink={0} border={["top"]} borderColor={palette().rule} />
          <box flexDirection="row" flexWrap="wrap" columnGap={3} flexShrink={0} paddingLeft={2} paddingRight={2}>
            <For each={steps()}>{(id) => <Button item={step(id)} colors={palette()} live={props.panel.focused} press={press} lift={lift} forget={forget} />}</For>
          </box>
          <Show when={props.panel.presentation !== "fullscreen"}>
            <box height={1} flexShrink={0} />
          </Show>
        </box>
      </Show>
    </box>
  )
}

/** The review panel: opens by itself or with /pr-panel. Returns its cleanup, or nothing on a host without a place for it. */
function panelPart(context) {
  // A host without these parts of the plugin API has no place for the panel: stay out of its way.
  const needed = [context?.ui?.slot, context?.ui?.panel?.open, context?.ui?.router?.navigate, context?.keymap?.layer, context?.data?.listen, context?.data?.session?.pending?.list]
  if (needed.some((part) => typeof part !== "function")) return undefined
  const data = context.data
  // Set when the TUI unloads the plugin: nothing is asked of the host after that.
  let disposed = false
  // The host keeps the newest messages and the inbox of the session on screen, of open tabs and of the few used last,
  // and drops those of other sessions. What the panel needs beyond them (the notices of the conversation, which a few model
  // steps push out of the newest messages, and the report waiting in a review session's inbox) is read from the
  // server by the reader in tui-model.mjs, which also knows which sessions are gone. Of the messages it asks for
  // the kind that AZPR writes. `version` makes what it holds reactive.
  const [version, setVersion] = createSignal(0)
  const reader = createReader({
    inbox: (sessionID) => context.client.session.inbox.list({ sessionID }),
    delivered:
      typeof context.client?.message?.list === "function"
        ? (sessionID, page) => context.client.message.list({ sessionID, type: "synthetic", ...page })
        : undefined,
    lookup: (sessionID) => data.session.sync(sessionID),
    present: (sessionID) => data.session.get(sessionID),
    list: (cursor) => context.client.session.list(cursor ? { cursor } : {}),
    changed: () => setVersion((count) => count + 1),
  })
  const source = {
    session: (id) => data.session.get(id),
    sessions: () => data.session.list(),
    status: (id) => data.session.status(id),
    messages: (id) => data.session.message.list(id),
    pending: (id) => (version(), [...data.session.pending.list(id), ...reader.entries(id)]),
  }
  const known = () => (version(), reader.known())
  const read = () => (version(), reader.read())

  // Sessions whose panel this plugin opened and the user has not closed. The host closes a panel when the
  // screen leaves its session; coming back to such a session opens it again.
  const wanted = new Set()
  // Why the panel is being opened without the user asking: "notice" or "return"; undefined when asked.
  let unasked
  // The session in which another plugin's panel is open; the host shows one panel at a time.
  let occupied
  // The steps at the panel's foot send a command of the server part, as the host's own prompt does for one
  // that is typed. A host without that, or without the dialogs that ask first, shows no such steps.
  const actions =
    typeof context.client?.session?.command === "function" && typeof context.ui?.dialog?.select === "function" && typeof context.ui?.toast?.show === "function"
      ? createActions({
          dialog: context.ui.dialog,
          toast: (options) => {
            if (!disposed) context.ui.toast.show(options)
          },
          send: (sessionID, command) => context.client.session.command({ sessionID, name: command.name, text: command.text }),
        })
      : undefined
  const state = {
    source,
    known,
    read,
    actions,
    titles: new Map(),
    lookup: reader.lookup,
    readInbox: reader.readInbox,
    dismiss: (sessionID) => void wanted.delete(sessionID),
    takeUnasked: () => {
      const value = unasked
      unasked = undefined
      return value
    },
  }

  context.ui.slot({
    append: "session.panel",
    render: (panel) => {
      // Every contribution is told which panel is open: remember where it is someone else's.
      createEffect(() => {
        occupied = panel.name === PANEL ? undefined : panel.sessionID
      })
      onCleanup(() => {
        occupied = undefined
      })
      return (
        <Show when={panel.name === PANEL}>
          <Panel context={context} panel={panel} state={state} />
        </Show>
      )
    },
  })

  const shown = (sessionID) => {
    const current = context.ui.panel.current()
    return current?.name === PANEL && current.sessionID === sessionID
  }
  // After a TUI restart the host has not loaded a run's sessions: the reader asks the server for them.
  const discover = (sessionID) => void reader.discover(conversationOf(data.session.get(sessionID)) ?? sessionID)
  /**
   * Show the panel in the session on screen. `byItself` says why when the user did not ask ("notice": one
   * arrived; "return": the screen came back to a session that had the panel): then neither a dialog nor
   * another plugin's panel is disturbed.
   */
  const show = (byItself) => {
    if (disposed) return false
    const route = context.ui.router.current()
    if (route.type !== "session") return false
    const sessionID = route.sessionID
    discover(sessionID)
    wanted.add(sessionID)
    if (shown(sessionID)) return true
    if (byItself && (occupied === sessionID || context.keymap.mode?.current?.() === "modal")) {
      if (byItself === "notice") context.ui.toast.show({ message: READY, variant: "info" })
      return false
    }
    unasked = byItself
    return context.ui.panel.open(PANEL)
  }

  const stop = data.listen((event) => {
    if (disposed) return
    const details = event?.details
    if (details?.type === "session.deleted") return reader.deleted(details.data?.sessionID)
    if (details?.type === "server.connected" || details?.type === "session.revert.committed") {
      // What was published while the TUI was away was missed, and a prompt that was undone took the messages after
      // it from the server: look everything up again, and let nothing that was asked before answer for now. The panel
      // on screen asks again for what it shows; the sessions of its conversation are asked for here, as when it opens.
      reader.reconnected()
      const route = context.ui.router.current()
      if (route.type === "session" && shown(route.sessionID)) discover(route.sessionID)
      return
    }
    if (details?.type !== "session.inbox.enqueued") return
    const item = details.data?.item
    // What was read of a session from the server is kept current: the host tells of each new notice, and names it
    // beside the item, not in it.
    reader.arrived(details.data?.sessionID, { ...item, id: details.data?.inboxID })
    // A run that starts, and a report or preview that arrives, opens the panel in the session on screen,
    // unless the notice says that the settings leave the panel to /pr-panel.
    if (item?.type !== "synthetic" || !opensPanel(item.payload?.text, item.payload?.metadata)) return
    const route = context.ui.router.current()
    if (route.type === "session" && route.sessionID === details.data.sessionID) show("notice")
  })

  context.ui.slot({
    append: "app",
    render: () => {
      createEffect(() => {
        const route = context.ui.router.current()
        if (route.type !== "session" || !wanted.has(route.sessionID)) return
        const sessionID = route.sessionID
        // After the session's view has mounted.
        setTimeout(() => {
          const now = context.ui.router.current()
          if (now.type === "session" && now.sessionID === sessionID && wanted.has(sessionID)) show("return")
        }, 0)
      })
      return null
    },
  })

  context.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: "azpr.panel",
        title: "AZPR: show or hide the review panel",
        description: "The sessions of the review in this conversation and its report or comment preview, rendered.",
        group: "AZPR",
        palette: true,
        slash: { name: "pr-panel" },
        run() {
          const route = context.ui.router.current()
          if (route.type !== "session") {
            context.ui.toast.show({ message: "AZPR: open a conversation first.", variant: "info" })
            return
          }
          if (shown(route.sessionID)) {
            wanted.delete(route.sessionID)
            context.ui.panel.close()
          } else show()
        },
      },
    ],
  }))

  return () => {
    disposed = true
    // An action that is open ends at its next step: nothing is sent by a part that was unloaded.
    actions?.stop()
    reader.dispose()
    stop?.()
  }
}

/**
 * A dialog that takes a secret and shows nothing of it. The host's own text prompt shows what is typed, and
 * its text fields have no hidden mode, so keys and pastes are taken here: the value lives in this closure
 * only and the screen holds bullets and a count, which neither a glance nor the terminal's own copy can read.
 * Resolves with the value ('' only where `optional`), or with undefined when the dialog was closed.
 */
function askSecret(context, options) {
  return new Promise((resolve) => {
    let settled = false
    const done = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    context.ui.dialog.show(
      () => (
        <Secret
          context={context}
          options={options}
          done={(value) => {
            done(value)
            context.ui.dialog.clear()
          }}
        />
      ),
      () => done(undefined),
    )
  })
}

function Secret(props) {
  let field
  let value = ""
  const [length, setLength] = createSignal(0)
  const palette = createMemo(() => colors(props.context.theme))
  // Far longer than any token: what is pasted beyond that is not kept.
  const set = (next) => {
    value = next.slice(0, 2048)
    setLength(value.length)
  }
  const submit = () => {
    if (value || props.options.optional) props.done(value)
  }
  const key = (event) => {
    const name = event?.name
    if (name === "return" || name === "enter" || name === "kpenter") {
      event.preventDefault?.()
      return submit()
    }
    if (name === "backspace" || name === "delete") {
      event.preventDefault?.()
      return set(value.slice(0, -1))
    }
    if (event?.ctrl && name === "u") {
      event.preventDefault?.()
      return set("")
    }
    const typed = event?.sequence
    // One printable character; what a terminal sends for other keys is longer or starts with a control character.
    if (!event?.ctrl && !event?.meta && typeof typed === "string" && [...typed].length === 1 && typed >= " " && typed !== "\x7f") {
      event.preventDefault?.()
      set(value + typed)
    }
  }
  // A token is one word: line breaks and blanks around a pasted one are not part of it.
  const paste = (event) => {
    event?.preventDefault?.()
    let pasted = ""
    try {
      pasted = new TextDecoder().decode(event?.bytes ?? new Uint8Array())
    } catch {}
    set(value + pasted.replace(/\s+/g, ""))
  }
  onMount(() => {
    const timer = setTimeout(() => {
      if (field && !field.isDestroyed) field.focus()
    }, 1)
    onCleanup(() => clearTimeout(timer))
  })
  onCleanup(() => {
    value = ""
  })
  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} gap={1}>
      <text fg={palette().base}>
        <b>{props.options.title}</b>
      </text>
      <Show when={props.options.problem}>
        <text fg={palette().failed}>{props.options.problem}</text>
      </Show>
      <text fg={palette().muted}>{props.options.description}</text>
      <box
        ref={(node) => {
          field = node
        }}
        focusable={true}
        onKeyDown={key}
        onPaste={paste}
        onMouseDown={() => {
          if (field && !field.isDestroyed) field.focus()
        }}
        backgroundColor={palette().hover ?? palette().surface}
        height={1}
        paddingLeft={1}
        flexShrink={0}
      >
        <text fg={length() ? palette().base : palette().muted}>
          {length() ? `${"•".repeat(Math.min(length(), 16))}  (${length()} characters, hidden)` : "Paste the token here; it is not shown"}
        </text>
      </box>
      <text fg={palette().muted}>enter save · ctrl+u clear · esc leave</text>
    </box>
  )
}

/**
 * The dialogs of /pr-setup: they open when the server part answers /pr-setup without options in the session
 * on screen, and from the command palette. Returns its cleanup, or nothing on a host without dialogs or RPC.
 */
function setupPart(context) {
  const needed = [context?.ui?.dialog?.select, context?.ui?.dialog?.prompt, context?.ui?.dialog?.confirm, context?.ui?.dialog?.alert, context?.ui?.dialog?.show, context?.ui?.toast?.show, context?.client?.rpc, context?.keymap?.layer, context?.data?.listen, context?.data?.location?.model?.list]
  if (needed.some((part) => typeof part !== "function")) return undefined
  let disposed = false
  const rpc = context.client.rpc(SETUP_RPC)
  // Each project directory has a server part of its own. Setup talks to the one of the session on screen, where
  // the review commands that follow will run; without a session, to the one of the directory this TUI works in.
  const onScreen = () => {
    const route = context.ui.router?.current?.()
    const session = route?.type === "session" ? context.data.session?.get?.(route.sessionID) : undefined
    return session?.location ?? context.location ?? context.data.location.default?.()
  }
  // While a setup is open its place is fixed: another project's session may come on screen meanwhile, and what
  // was checked for one project's server part must not be saved by another's.
  let pinned
  const place = () => (pinned ? pinned.at : onScreen())
  const call = (method, input = {}) => {
    const directory = place()?.directory
    return rpc[method](input, directory ? { location: { directory } } : undefined)
  }
  // The models the host offers that can call tools, as the server part will accept them.
  const models = async () => {
    const at = place()
    await Promise.all([context.data.location.model.sync?.(at), context.data.location.provider?.sync?.(at)]).catch(() => {})
    const providers = new Map((context.data.location.provider?.list?.(at) ?? []).map((provider) => [provider.id, provider.name ?? provider.id]))
    return (context.data.location.model.list(at) ?? [])
      .filter((model) => model?.enabled !== false && model?.capabilities?.tools === true && typeof model.providerID === "string" && typeof model.id === "string")
      .map((model) => ({
        id: `${model.providerID}/${model.id}`,
        name: typeof model.name === "string" && model.name ? model.name : model.id,
        provider: providers.get(model.providerID) ?? model.providerID,
        variants: (Array.isArray(model.variants) ? model.variants : []).map((variant) => variant?.id).filter((id) => typeof id === "string" && id),
      }))
  }
  const setup = createSetup({
    call,
    dialog: context.ui.dialog,
    secret: (options) => askSecret(context, options),
    toast: (options) => {
      if (!disposed) context.ui.toast.show(options)
    },
    models,
    pin: () => {
      const mine = (pinned = { at: onScreen() })
      return () => {
        if (pinned === mine) pinned = undefined
      }
    },
  })
  const stop = context.data.listen((event) => {
    if (disposed) return
    const details = event?.details
    if (details?.type !== "session.inbox.enqueued") return
    const item = details.data?.item
    if (item?.type !== "synthetic" || !isSetupNotice(item.payload?.metadata)) return
    // Only where the person just typed /pr-setup: the session on screen.
    const route = context.ui.router?.current?.()
    if (route?.type === "session" && route.sessionID === details.data.sessionID) void setup.open()
  })

  context.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: "azpr.setup",
        title: "AZPR: settings",
        description: "Set AZPR up, or show and change its settings: organization, token, proxy, models and more.",
        group: "AZPR",
        palette: true,
        run() {
          void setup.open()
        },
      },
    ],
  }))

  // Say once how to set AZPR up when it has no usable settings. The server part may still be loading when the
  // TUI starts, so it is asked a second time a little later; neither timer outlives this part.
  const timers = [1500, 6000].map((delay) => setTimeout(() => !disposed && void setup.hint(), delay))

  return () => {
    disposed = true
    // A setup that is open ends at its next step: nothing is saved by a part that was unloaded.
    setup.stop()
    timers.forEach(clearTimeout)
    stop?.()
  }
}

export default {
  id: "azpr.tui",
  setup(context) {
    // Each part checks for itself what it needs of the host, and stays out of the way where that is missing.
    const stops = [panelPart(context), setupPart(context)].filter((stop) => typeof stop === "function")
    return () => stops.forEach((stop) => stop())
  },
}
