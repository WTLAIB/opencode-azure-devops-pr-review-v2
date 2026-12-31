/**
 * What AZPR's terminal panel shows, worked out from what AZPR itself sent: the
 * notices in a conversation, the report queued to a review session, and the
 * sessions' `metadata.azpr`. Nothing here imports OpenTUI or the host: the view
 * (tui-view.jsx) hands it plain data, and so do the tests.
 *
 * The panel never sends a prompt, never reads AZPR's settings file and never
 * decides anything about a review. It only reads texts whose form the runtime
 * owns (attribution.mjs, runtime.mjs) and what the runtime sends along with
 * its notices: the one setting meant for it, and what a notice offers as a
 * next step (`nextOf` for a review or a preview, `againOf` for the next round
 * of a review, `stopOf` for a run under way), which the rows of
 * tui-actions.mjs turn into the command a person picks.
 * tests/tui-model.test.mjs holds that form.
 */

/** The panel's name in the host's `session.panel` slot; names are shared between plugins. */
export const PANEL = 'azpr.panel';

const SESSION = 'ses_[A-Za-z0-9]+';
// `[AZPR <run>] STATUS…` for a run's notices; `[AZPR] …` for a command that answered at once.
const HEAD = /^\[AZPR(?: ([a-f0-9]{8}))?\] ?(?:([A-Z_]+)\b)?/;
const STAGE = new RegExp(`^- (azpr-[a-z-]+)(?: \\[([^\\]]+)\\])?: ([A-Z_]+); session=(${SESSION})`, 'gm');
// The block of a notice that encloses a document: its name (report or comment) and its text.
const DATA = /<azpr_(report|comment)_data>\n([\s\S]*?)\n<\/azpr_\1_data>/;
// A line of its own in a receipt: what a failure's reason quotes within its line names no session.
const REPORT_SESSION = new RegExp(`^Report delivery: report queued to session=(${SESSION})\\.$`, 'm');
// A comment run names the review it acts on: in its STARTED notice and in the head of its receipt. In the STARTED
// notice the words are read only where the runtime writes them: in a comment run's notice, right after the fixed
// sentence that every STARTED notice holds. A review's STARTED notice can hold the repository's name (a review made
// with `--since` names its PR), which is text of the PR's address and may read like anything.
const ACTS_ON = /^\[AZPR [a-f0-9]{8}\] STARTED \/pr-comment\b[^\n]*?; the result will return to this conversation\. It acts on review ([a-f0-9]{8}) /;
const SOURCE_REVIEW = /; source review=([a-f0-9]{8})/;
const RUN_STARTED = /^\[AZPR [a-f0-9]{8}\] STARTED \/pr-(?:review|quick|deep|comment)\b/;
// The command a STARTED notice names, of those that start a run (a check is one, though it opens no panel).
const STARTED_COMMAND = /^\[AZPR [a-f0-9]{8}\] STARTED \/(pr-(?:review|quick|deep|comment|check))\b/;
// A run's receipt: its status, then `;`, a line break or the end. Text follows STARTED and PROGRESS, and a run
// also says things that are neither (`[AZPR <run>] Automatic preview skipped: …`).
const RECEIPT = /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/;
// The receipt of a comment run whose preview another command replaced before it could be shown, and that of a run
// whose process ended before it had one (a later process delivers it): the run has ended, but that is not what
// happened last.
const REPLACED = 'REPLACED', INTERRUPTED = 'INTERRUPTED';
// The status of a run that did not finish, where the run itself says so (INTERRUPTED is a later process's word).
const UNFINISHED = ['INCOMPLETE', 'CANCELLED', 'TIMED_OUT'];
const REPORT_HEAD = '# AZPR ';
// `/pr-comment [review] --show` answers at once with a review's saved preview, and names the review.
const SAVED_PREVIEW = /^\[AZPR\] Saved preview of review ([a-f0-9]{8})\b/;
// The summary table of a report or preview, whose cells the runtime writes with numeric character references.
const SUMMARY_TABLE = /^\| Severity \| Summary \| [^|\n]+ \|$/;
const MARKER = /^<!-- azpr-comment:[a-f0-9]{32} -->$/;
// The opening line of a fenced code block: backticks with no further backtick on the line, or tildes.
// `(?!`)` holds the run whole: without it the rest of the line is read again for each shorter part of a long run.
const FENCE = /^ {0,3}(?:(`{3,})(?!`)(?!.*`)|(~{3,}))/;

/**
 * What the runtime itself wrote in a notice: everything before the report or preview it encloses.
 * The stage lines and the report session are facts only there; the enclosed text is a model's, and a
 * line in it that looks like one of them is just text.
 */
const ledgerOf = text => text.split(/^<azpr_(?:report|comment)_data>$/m)[0];

/**
 * A block's text as it was before the runtime enclosed it. The runtime writes the block's own closing tag
 * as `&lt;/azpr_NAME_data&gt;` and gives text that already had that form one more level of `&amp;` (see
 * `enclose` in attribution.mjs): one level is taken off here, and nothing else is changed. A finding that
 * quotes the tag is then shown as publication posts it.
 */
export function disclose(name, text) {
  const tag = `/azpr_${name}_data`;
  return text.replace(new RegExp(`&((?:amp;)*)lt;${tag}&((?:amp;)*)gt;`, 'g'), (found, left, right) =>
    (left === '' && right === '' ? `<${tag}>` : left && right ? `&${left.slice(4)}lt;${tag}&${right.slice(4)}gt;` : found));
}

/**
 * The block of a notice that encloses a report or preview, or undefined: also for an empty block, which the
 * receipt of a comment run carries when the run failed or was stopped before it had a preview.
 */
const blockIn = text => {
  const found = DATA.exec(text);
  return found?.[2].trim() ? found : undefined;
};
const encloses = text => blockIn(text) !== undefined;
/** The report or preview a notice encloses, as it was written, or undefined. */
const enclosedIn = text => {
  const found = blockIn(text);
  return found && disclose(found[1], found[2]);
};

/** Whether a receipt brings a report or preview: it encloses one, or names the session that holds the report. */
const bringsDocument = text => encloses(text) || REPORT_SESSION.test(ledgerOf(text));

/** The text of a delivered message, or of a notice that still waits in a session's inbox. */
export const textOf = entry =>
  typeof entry?.text === 'string' ? entry.text : typeof entry?.payload?.text === 'string' ? entry.payload.text : typeof entry?.description === 'string' ? entry.description : '';
/** What the runtime stored with a notice for clients that read it; a message has it itself, an inbox item in its payload. */
const metadataOf = entry => entry?.metadata ?? entry?.payload?.metadata;

const COPIED = /^(.+_)(\d+)$/;
/**
 * The order of two notices by their IDs, the older one first: IDs sort by creation time, across sessions too. The
 * messages that the host copies into a forked conversation have one ID for all of them, the fork's, and then their
 * number, written without leading zeros: those sort by that number, so that what was said last stays last there.
 */
function byCreation(a, b) {
  const [, from = a, number = -1] = COPIED.exec(a) ?? [], [, other = b, against = -1] = COPIED.exec(b) ?? [];
  return from === other ? number - against : from < other ? -1 : 1;
}

/**
 * A session's synthetic entries, oldest first: delivered messages and what its
 * inbox still holds. AZPR queues its notices without waking the session, so
 * most of them are in the inbox; the host shows both as messages for the
 * session on screen, and only the inbox for others once it was read.
 */
export function syntheticOf(messages, pending) {
  const entries = new Map();
  for (const entry of [...(messages ?? []), ...(pending ?? [])]) {
    if (entry?.type === 'synthetic' && typeof entry.id === 'string') entries.set(entry.id, { text: textOf(entry), ...(metadataOf(entry) === undefined ? {} : { metadata: metadataOf(entry) }) });
  }
  return [...entries].sort(([a], [b]) => byCreation(a, b)).map(([id, entry]) => ({ id, ...entry }));
}

/** AZPR's notices among a session's synthetic entries. */
export function noticesOf(entries) {
  return entries.flatMap(({ id, text, metadata }) => {
    const head = HEAD.exec(text);
    if (!head) return [];
    const [, run, status = ''] = head;
    // NOTE: something a run says besides its start, its progress and its receipt; it changes nothing shown.
    const kind = !run ? 'ANSWER' : status === 'STARTED' ? 'STARTED' : status === 'PROGRESS' ? 'PROGRESS' : RECEIPT.test(text) ? 'RECEIPT' : 'NOTE';
    return [{ id, run, kind, status: kind === 'NOTE' ? '' : status, text, ...(metadata === undefined ? {} : { metadata }) }];
  });
}

/** The report AZPR queued to a review session, or '' when these entries hold none. */
export const reportIn = entries => entries.map(entry => entry.text).findLast(text => text.startsWith(REPORT_HEAD)) ?? '';

/**
 * A notice that opens the panel by itself in the session on screen: a review or
 * comment run that starts, and a document that arrives: a report, a preview,
 * the table of /pr-check. Progress notices and answers without a document do
 * not, and no notice does with the setting terminalPanel: manual, which the
 * runtime writes into the metadata of every notice it sends (`azpr.panel`).
 */
export const opensPanel = (text, metadata) =>
  typeof text === 'string' && metadata?.azpr?.panel !== 'manual' &&
  (RUN_STARTED.test(text) || (HEAD.test(text) && bringsDocument(text)));

/**
 * The same Markdown, made readable in a terminal. AZPR writes the cells of its
 * summary table with numeric character references so that Azure DevOps shows
 * their characters literally, and marks its comments with HTML comments that
 * Azure DevOps hides. A terminal renderer need do neither (OpenCode 2.3.x
 * decodes no reference; 2.4.0 and later decode them as Markdown asks, and the
 * table reads the same there): in that table,
 * show each such character, escaped so that Markdown reads none of them as
 * markup (a file named `__init__.py` keeps its underscores, a backtick stays
 * a backtick, as on the PR), and leave the marker lines out.
 *
 * Only those two things change, and only where the runtime wrote them: a marker
 * that stands alone between blank lines, and a table that begins after a blank
 * line with the summary's header and its delimiter row. A reference or a marker
 * that a finding quotes, in a code block, in a code span that runs over several
 * lines or anywhere else, is its text: the preview shown must be the preview
 * that publication posts.
 */
export function readable(markdown) {
  const lines = String(markdown ?? '').split('\n'), shown = [];
  const blank = index => index < 0 || index >= lines.length || lines[index].trim() === '';
  let fence = null, table = false;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      // A fence ends with at least as many of its own characters and nothing else.
      if (new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(line)) fence = null;
      shown.push(line);
      continue;
    }
    const opened = FENCE.exec(line);
    if (opened) { fence = opened[1] ?? opened[2]; table = false; shown.push(line); continue; }
    // The runtime puts each marker in a paragraph of its own. A line of a longer paragraph may be inside a code
    // span, which can run over several lines but never over a blank one.
    if (MARKER.test(line) && blank(index - 1) && blank(index + 1)) continue;
    if (SUMMARY_TABLE.test(line) && blank(index - 1) && /^\|(?: --- \|)+$/.test(lines[index + 1] ?? '')) { table = true; shown.push(line); continue; }
    table &&= line.startsWith('|');
    // The characters the runtime writes as references (see `cell` in renderReviewSummary), each one literal.
    shown.push(!table ? line : line.replace(/&#(\d{2,3});/g, (reference, code) => {
      const character = String.fromCharCode(Number(code));
      return /[&<>|`*_[\]\\]/.test(character) ? `\\${character}` : reference;
    }));
  }
  return shown.join('\n');
}

const REVIEW_ID = /^[a-f0-9]{8}$/;
// The word for what the review's comments were when the step was offered; the commands hand it back (--seen).
const STATE = /^[a-f0-9]{12}$/;
const FINDING_ID = /^[A-Z]+-\d+$/;
const LEVELS = ['high', 'medium', 'low'];
// The command of the next round as the runtime writes it (`nextRound` in runtime.mjs): one of the three review
// commands, the page of a PR, whose names hold no character but letters, digits, `-_.~` and percent signs, `--since`,
// and the one comment flag that says what becomes of the comments.
const NEXT_ROUND = /^\/(pr-(?:review|quick|deep)) (https:\/\/dev\.azure\.com\/[\w.~%-]+\/[\w.~%-]+\/_git\/[\w.~%-]+\/pullrequest\/([1-9]\d{0,15}) --since (--preview|--publish|--no-comment))$/;
// The receipts after which a review can have its next round: its own, and those of its comments' runs that ended.
const ENDED = ['COMPLETE', 'PREVIEW', 'POSTED', 'PARTIALLY_POSTED', 'NOTHING_TO_POST'];
/** Which review and PR a step is about, in the runtime's words: only ever shown. */
const aboutOf = next => (typeof next.target === 'string' ? next.target.replace(/\s+/g, ' ').trim().slice(0, 200) : '');

/**
 * What a preview's notice offers next, as the runtime stored it with the notice (`azpr.next`; see
 * `previewActions` in comments.mjs), or undefined. Every value is checked here, since commands are made of
 * them: the review, the word for its comments (`state`) and each finding by their form, each level by name. A
 * summary is the review's own text and is only ever shown. Anything that is not as expected makes the whole of
 * it nothing: a person then types the commands, as the receipt says them. That includes an offer without the
 * word: its commands could not say what they were picked for.
 */
export function nextOf(metadata, review) {
  const next = metadata?.azpr?.next;
  if (next === null || typeof next !== 'object' || !REVIEW_ID.test(next.review ?? '') || next.review !== review || !STATE.test(next.state ?? '') || !Array.isArray(next.findings)) return undefined;
  const findings = [];
  for (const finding of next.findings) {
    if (finding === null || typeof finding !== 'object' || !FINDING_ID.test(finding.id ?? '') || !LEVELS.includes(finding.severity) ||
        (finding.original !== undefined && !LEVELS.includes(finding.original)) || findings.some(other => other.id === finding.id)) return undefined;
    findings.push({ id: finding.id, severity: finding.severity, ...(finding.original === undefined || finding.original === finding.severity ? {} : { original: finding.original }),
      excluded: finding.excluded === true, summary: typeof finding.summary === 'string' ? finding.summary.replace(/\s+/g, ' ').trim().slice(0, 160) : '' });
  }
  return { review: next.review, state: next.state, target: aboutOf(next),
    plan: next.plan === true, publish: next.publish === true && next.plan !== true, adjust: next.adjust === true, posts: Number.isInteger(next.posts) && next.posts >= 0 ? next.posts : 0, findings };
}

/**
 * The next round of a review, as the runtime stored it with a notice (`azpr.next.again`: the whole command), or
 * undefined: its command by name and text, the number of its PR, and the flag that says what becomes of the comments.
 * It is checked as the rest is, by its form, and apart from the rest: a notice can offer it alone.
 */
export function againOf(metadata, review) {
  const next = metadata?.azpr?.next;
  if (next === null || typeof next !== 'object' || !REVIEW_ID.test(next.review ?? '') || next.review !== review || typeof next.again !== 'string') return undefined;
  const [, name, text, pr, comments] = NEXT_ROUND.exec(next.again) ?? [];
  return name ? { name, text, pr, comments } : undefined;
}

/**
 * The run a STARTED notice says can be stopped, as the runtime stored it with the notice (`azpr.next.stop`), or
 * undefined. A command is made of it, so it is checked like the rest: by its form, and as the ID of the very run
 * the notice starts. A notice of an earlier version says nothing of it, and its run is stopped by typing.
 */
export function stopOf(metadata, run) {
  const stop = metadata?.azpr?.next?.stop;
  // A run's ID has the form of a review's: a review is named after the run that made it.
  return typeof stop === 'string' && REVIEW_ID.test(stop) && stop === run ? stop : undefined;
}

/** Whether a failed request says that the session is not there, as opposed to a request that did not get through. */
export const notFound = error => /NotFound|\b404\b/.test(String(error?.name ?? '') + String(error?._tag ?? '') + String(error));

/**
 * What looking a session up established, from the lookup's outcome (as
 * `Promise.allSettled` gives it) and whether the host has the session now:
 * 'exists'; 'missing', only when the server said so, by a not-found answer or
 * a lookup that succeeded and found nothing; otherwise 'retry', since a request
 * that failed says nothing about the session, and the host not having a session
 * loaded is the usual case. The lookup reads the session itself, never what the
 * session holds: whose it is must be known before anything of it is read.
 */
export function lookupOutcome(looked, present) {
  if (looked.status === 'rejected') return notFound(looked.reason) ? 'missing' : 'retry';
  return present ? 'exists' : 'missing';
}

// How many of a session's notices are asked for at once: the most that OpenCode gives in one answer.
const NOTICE_PAGE = 200;

/**
 * What the panel reads from the server: the notices of the conversation, of which the host has only the
 * newest messages, and what waits in other sessions than the one on screen. It is kept apart from the view
 * so that the order of its requests and their races are tested with delayed answers.
 *
 * The host is asked through the functions given:
 *   inbox(sessionID)   → what waits in that session's inbox (an array, or `{ data }`)
 *   delivered(sessionID, page) → that session's notices among its messages, newest first, one page: `page` holds the
 *                        `limit` and, after the first page, its `cursor.next` as `cursor`; `{ data, cursor }`; optional
 *   lookup(sessionID)  → load the session itself into the host (nothing it holds)
 *   present(sessionID) → whether the host has the session now
 *   list(cursor)       → a page of the server's sessions, `{ data, cursor }`
 *   changed()          → called whenever what the reader holds has changed
 *   pause(ms)          → a wait between attempts
 *
 * The rules it keeps:
 * - A session is looked up before anything it holds is read; the model decides from the session's own
 *   metadata whose it is, and only then names its inbox (see buildPanel).
 * - A session counts as gone only when the server said so (lookupOutcome, notFound), and then it stays
 *   gone until the server reconnects: a lookup that was under way and answers later, from what the host
 *   still holds, does not bring it back.
 * - From the moment a session's notices are asked for, every notice the host reports for it is kept,
 *   whatever becomes of the requests: while they are under way, after they failed, and afterwards.
 * - An inbox is read before the messages: a notice that is delivered between the two reads was still in
 *   the inbox for the first. What the inbox answered is kept also when the messages cannot be read.
 * - A request that failed is made again a few times; then it is left until the server reconnects. One
 *   lookup of a session is under way or waiting for its next attempt at a time, however often it is asked for.
 * - What was asked before a reconnection is out of date when it answers: it is dropped and nothing is
 *   marked as read by it, since notices were missed while the TUI was away.
 * - The entries of the `kept` sessions read last are held; one that was let go is read again when needed.
 *   A session with a read under way is held beside them and is not let go before that read has ended.
 */
export function createReader({ inbox, delivered, lookup, present, list, changed = () => {}, pause = ms => new Promise(done => setTimeout(done, ms)), kept = 24 }) {
  let connection = 0, disposed = false;
  let known = {}, read = {};
  const fetched = new Map();    // session → entries read from the server or reported since; the session read last comes last
  const failed = new Map();     // session → lookups that failed without an answer about the session
  const looking = new Map();    // session → its lookup under way, or the wait for its next attempt
  const reading = new Set();    // `<session>:<token>` reads under way
  const discovered = new Set(); // conversations whose sessions were asked for from the server
  const listOf = result => (Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : []);
  // Of what a session holds the kind AZPR writes: a prompt that waits in an inbox comes with its attachments, whole.
  const writtenIn = result => listOf(result).filter(entry => entry?.type === 'synthetic');
  const gone = sessionID => known[sessionID] === 'missing';
  /** Let go of what was read of a session, and of the marks that it was read. */
  const forget = sessionID => {
    fetched.delete(sessionID);
    read = Object.fromEntries(Object.entries(read).filter(([key]) => !key.startsWith(`${sessionID}:`)));
  };
  const mark = (sessionID, value) => {
    // Gone stays gone: nothing that answers later says otherwise.
    if (known[sessionID] === value || gone(sessionID)) return;
    known = { ...known, [sessionID]: value };
    if (value === 'missing') forget(sessionID);
    changed();
  };
  const beingRead = sessionID => { for (const key of reading) if (key.startsWith(`${sessionID}:`)) return true; return false; };
  /**
   * Hold what was read of the `kept` sessions read last, and beside them every session that has a read under
   * way. One of those is not let go: what a read's requests answer one after the other belongs together, and
   * so does what the host reports meanwhile; let go in between, the session would be held again with the later
   * answer alone, and its read would end as if it had read everything. Nor does it take the place of one that
   * was read: while many reads wait for their answers, what the panel shows stays held. (A read whose requests
   * never answer keeps its session held until the server reconnects, like its place among the reads under way.)
   */
  const letGo = () => {
    const idle = [...fetched.keys()].filter(id => !beingRead(id));
    for (const id of idle.slice(0, Math.max(0, idle.length - kept))) forget(id);
  };
  const keep = (sessionID, entries) => {
    fetched.delete(sessionID);
    fetched.set(sessionID, entries);
    letGo();
    changed();
  };

  /**
   * Read a session's notices into what is held of it: its inbox and, with `messages`, the delivered ones.
   * Throws when a request failed; what the other one answered is held all the same.
   */
  async function fetchEntries(sessionID, messages) {
    const asked = connection;
    const stale = () => asked !== connection || disposed || gone(sessionID);
    if (stale()) return;
    const pending = await inbox(sessionID);
    if (stale()) return;
    // With what is held of this session already: what was read before, and what the host reported meanwhile.
    keep(sessionID, mergeEntries(fetched.get(sessionID) ?? [], writtenIn(pending)));
    if (!messages || !delivered) return;
    // All of them, page by page: the review shown can be older than the last notices of a long conversation.
    for (let cursor; ;) {
      const told = await delivered(sessionID, { limit: NOTICE_PAGE, ...(cursor === undefined ? {} : { cursor }) });
      if (stale()) return;
      keep(sessionID, mergeEntries(writtenIn(told), fetched.get(sessionID) ?? []));
      const next = told?.cursor?.next;
      if (listOf(told).length < NOTICE_PAGE || typeof next !== 'string' || next === cursor) return;
      cursor = next;
    }
  }

  /** Look a session up: one lookup, or the wait for its next attempt, at a time. */
  function lookupSession(sessionID) {
    if (disposed || gone(sessionID) || failed.get(sessionID) >= 4) return Promise.resolve();
    const running = looking.get(sessionID);
    if (running) return running;
    const asked = connection;
    const started = (async () => {
      const [looked] = await Promise.allSettled([Promise.resolve().then(() => lookup(sessionID))]);
      if (asked !== connection || disposed) return;
      const outcome = lookupOutcome(looked, Boolean(present(sessionID)));
      if (outcome !== 'retry') {
        failed.delete(sessionID);
        looking.delete(sessionID);
        return mark(sessionID, outcome);
      }
      const count = (failed.get(sessionID) ?? 0) + 1;
      failed.set(sessionID, count);
      if (count >= 4) return void looking.delete(sessionID);
      // Again, further apart. Until then this lookup stands for the session: asking for it again, as the panel
      // does whenever anything changes, neither shortens the wait nor uses up an attempt.
      await pause(500 * 2 ** count);
      if (asked !== connection || disposed) return;
      looking.delete(sessionID);
      return lookupSession(sessionID);
    })();
    looking.set(sessionID, started);
    return started;
  }

  /**
   * Read the inbox of a session the model named: the one that holds a report (`report`: a report that is
   * not there after a moment is not coming; it is among the messages when someone prompted that session
   * since), or a conversation's, for its notices, pending and delivered.
   */
  function readInbox(sessionID, token, report) {
    const key = `${sessionID}:${token}`;
    if (disposed || gone(sessionID) || read[key] || reading.has(key)) return Promise.resolve();
    reading.add(key);
    // Held from now on, also while it is empty: every notice the host reports for this session is kept.
    if (!fetched.has(sessionID)) keep(sessionID, []);
    const asked = connection;
    const attempt = async (left, messages) => {
      try {
        await fetchEntries(sessionID, messages);
        if (asked !== connection) return;
        if (!report || reportIn(syntheticOf(fetched.get(sessionID) ?? [], []))) return;
      } catch (error) {
        if (asked !== connection) return;
        if (notFound(error)) return mark(sessionID, 'missing');
      }
      // A session that was deleted meanwhile has nothing more to read.
      if (left <= 1 || disposed || gone(sessionID)) return;
      await pause(400);
      if (asked !== connection) return;
      return attempt(left - 1, true);
    };
    return attempt(4, !report).finally(() => {
      // A read from before a reconnection says nothing about now: the reconnection started everything anew.
      if (asked !== connection) return;
      reading.delete(key);
      // Marked as read while its session is held (one that is gone has nothing more to read), and the session
      // read last from now on. When more reads have ended than sessions are kept, the one read longest ago is
      // let go, with its marks, and read again when the panel needs it.
      const held = fetched.get(sessionID);
      if (held && !gone(sessionID)) {
        fetched.delete(sessionID);
        fetched.set(sessionID, held);
        read = { ...read, [key]: true };
      }
      letGo();
      changed();
    });
  }

  /**
   * Ask the server for the sessions of a conversation, once per conversation and connection: after a restart of
   * the TUI the host has not loaded a run's sessions. Each one that says itself that it is the conversation's is
   * looked up. At most five pages are read.
   */
  function discover(conversation) {
    if (disposed || discovered.has(conversation)) return Promise.resolve();
    discovered.add(conversation);
    const asked = connection;
    const page = async (cursor, left) => {
      const result = await list(cursor);
      if (asked !== connection || disposed) return;
      for (const session of listOf(result)) if (conversationOf(session) === conversation && typeof session.id === 'string') void lookupSession(session.id);
      const next = result?.cursor?.next;
      if (typeof next === 'string' && next !== cursor && left > 1) return page(next, left - 1);
    };
    // A list that could not be read is asked for again the next time the panel is shown.
    return page(undefined, 5).catch(() => { if (asked === connection) discovered.delete(conversation); });
  }

  return {
    /** What is held of a session: read from the server or reported since; [] for one that was not read or was let go. */
    entries: sessionID => fetched.get(sessionID) ?? [],
    /** Sessions looked up: 'exists' or 'missing'. */
    known: () => known,
    /** Reads that ended, as `<session>:<token>`. */
    read: () => read,
    lookup: lookupSession,
    readInbox,
    discover,

    /** A notice the host reported for a session: kept when that session's notices were asked for. */
    arrived(sessionID, item) {
      if (disposed || item?.type !== 'synthetic' || typeof item.id !== 'string') return;
      const held = fetched.get(sessionID);
      if (held && !held.some(entry => entry.id === item.id)) keep(sessionID, [...held, item]);
    },

    /** The server said that a session was deleted. */
    deleted(sessionID) {
      if (typeof sessionID === 'string') mark(sessionID, 'missing');
    },

    /** The server is connected again: what was missed meanwhile is read anew, and nothing asked before counts. */
    reconnected() {
      connection++;
      failed.clear();
      looking.clear();
      reading.clear();
      discovered.clear();
      fetched.clear();
      known = {};
      read = {};
      changed();
    },

    /** The TUI unloads the plugin: nothing is asked of the host after this. */
    dispose() {
      disposed = true;
    },
  };
}

const TITLE = /^\[AZPR ([a-f0-9]{8})\] /;
const short = title => String(title).replace(TITLE, '');

// A name the runtime gives a session: its stage, its label in parentheses, and from the second attempt on the
// attempt after them (stageName in attribution.mjs: "Review (reviewer 1 of 2, part 3 of 7), attempt 2").
const STAGE_TITLE = /^([^()]*?)(?: \(([^()]*)\))?(?:, attempt (\d+))?$/;

/** The stages of a run in the order they run, by their names (`ROLES` in config.mjs, which this process does not load). */
export const PIPELINE = ['Fix check', 'Review', 'Duplicate check', 'Severity rating', 'Comment plan'];
/**
 * The order of two session rows by their names: numbers by value ("part 2 of 12" before "part 10 of 12"). A name of
 * the runtime's form is compared by its stage and label, without the parentheses, and then by its attempt, so that a
 * session comes before its later attempts and they before the halves of a split ("Review", "Review, attempt 2",
 * "Review (part 1a of 1)"); any other name, one a person gave, as it is.
 */
function sessionOrder(a, b) {
  const parse = label => {
    const match = STAGE_TITLE.exec(label);
    return match ? { name: match[2] === undefined ? match[1] : `${match[1]} ${match[2]}`, attempt: Number(match[3] ?? 1) } : { name: label, attempt: 1 };
  };
  const x = parse(a), y = parse(b), place = name => PIPELINE.findIndex(stage => name.startsWith(stage));
  return place(x.name) - place(y.name) || x.name.localeCompare(y.name, 'en', { numeric: true }) || x.attempt - y.attempt;
}

/**
 * The conversation one of AZPR's own sessions belongs to, by what the session itself says: AZPR's
 * metadata. Undefined for any other session, a conversation included.
 */
export function conversationOf(session) {
  const azpr = session?.metadata?.azpr;
  return typeof azpr?.conversation === 'string' ? azpr.conversation : undefined;
}

/**
 * Whether a session the host has is this conversation's and, where `run` is given, that run's, by what
 * the session itself says (AZPR's metadata): never by a text that names it.
 */
const belongs = (session, conversation, run) => {
  const azpr = session.metadata?.azpr;
  return Boolean(azpr) && azpr.conversation === conversation && (run === undefined || azpr.run === run);
};

/** Entries of several lists as one, each ID once (a later list's entry wins), for what was read and what arrived meanwhile. */
export const mergeEntries = (...lists) => [...new Map(lists.flat().filter(entry => typeof entry?.id === 'string').map(entry => [entry.id, entry])).values()];

/**
 * The colour of a session's row, its dot and its state word alike: at work, not done as asked (a failed stage, or
 * one that OpenCode ended before its run did), or done. The row says its state first, in this colour, so that what
 * the session is (such as "Review (reviewer 1 of 2, part 3 of 7)") is never read as whether it is done.
 */
export const toneOf = state => state === 'running' ? 'running' : state === 'failed' || state === 'interrupted' ? 'failed' : 'done';

/**
 * What the panel shows for the session on screen.
 *
 * `source` reads the host's data as the TUI has it loaded:
 *   session(id) → { id, title, metadata, … } | undefined, sessions() → those the TUI knows,
 *   status(id) → 'running' | 'idle', messages(id) and pending(id) → entries of that session.
 * `known` says which sessions were looked up and are gone ('missing'); `read`
 * names the inboxes read so far, as `<session>:<notice that named it>`;
 * `titles` keeps the names of sessions seen while they existed.
 *
 * The result lists in `needs` the sessions to look up before more can be shown,
 * in `inbox` the report session whose inbox holds the document, and in
 * `notices` the conversation whose notices are to be read, until they were,
 * whichever of its sessions is on screen. Only a session that proved to be
 * this conversation's is named in `inbox`.
 */
export function buildPanel(source, sessionID, { known = {}, read = {}, titles = new Map() } = {}) {
  const needs = new Set();
  const entriesOf = id => syntheticOf(source.messages(id), source.pending(id));
  const self = source.session(sessionID);
  // In one of AZPR's own sessions the notices are in the conversation that started the run, and with them those
  // of commands typed in this session, which the runtime answers here (IDs sort by creation time across sessions).
  const conversation = conversationOf(self) ?? sessionID;
  if (conversation !== sessionID && !source.session(conversation) && known[conversation] !== 'missing') needs.add(conversation);
  // Even of the session on screen the host holds only the newest messages, and every step of a model is one:
  // the conversation's notices are read from the server, once, wherever the panel is and whatever the host holds.
  const notes = known[conversation] !== 'missing' && !read[`${conversation}:notices`] ? { sessionID: conversation, token: 'notices' } : undefined;
  const entries = conversation === sessionID ? entriesOf(conversation)
    : mergeEntries(entriesOf(conversation), entriesOf(sessionID)).sort((a, b) => byCreation(a.id, b.id));
  const notices = noticesOf(entries);
  // Each run's start, progress and receipts, sorted out once: a conversation may hold hundreds of runs.
  const told = new Map();
  for (const notice of notices) {
    if (!notice.run || notice.kind === 'NOTE') continue;
    if (!told.has(notice.run)) told.set(notice.run, []);
    told.get(notice.run).push(notice);
  }
  const notesOf = run => told.get(run) ?? [];
  // A run's status is its last receipt, INTERRUPTED only where it has no other: one that arrives after its run's
  // own receipt (whose record could not be removed) changes neither the status nor what that receipt offers.
  const receiptOf = run => {
    const receipts = notesOf(run).filter(notice => notice.kind === 'RECEIPT');
    return receipts.findLast(notice => notice.status !== INTERRUPTED) ?? receipts.at(-1);
  };
  // The runs with nothing to show: a review or a check that did not finish (refused by `--since`, failed, stopped or
  // timed out), no receipt of which brings a document. It changed nothing of what was there before it. Not so a comment
  // run, which may have saved adjustments before it failed, nor a run that OpenCode ended, whose review may be saved:
  // its receipt says so.
  const nothingToShow = new Set();
  for (const [run, notes] of told) {
    const command = STARTED_COMMAND.exec(notes.find(notice => notice.kind === 'STARTED')?.text ?? '')?.[1];
    const receipts = notes.filter(notice => notice.kind === 'RECEIPT' && notice.status !== INTERRUPTED);
    if (command && command !== 'pr-comment' && receipts.length && receipts.every(notice => UNFINISHED.includes(notice.status) && !bringsDocument(notice.text))) nothingToShow.add(run);
  }
  // What the panel is about is what happened last: a run that started, progressed or ended, or a saved preview
  // shown again, which names its review. What a run says besides (a review's note that no preview follows can
  // arrive after the next run started) changes nothing, and neither does an answer without a document.
  // A run that ended REPLACED has a receipt, so that a panel which shows it running sees it end, but that
  // receipt is not what happened last: the command that replaced its preview is, wherever it was answered. So it
  // is with INTERRUPTED, which a later process delivers for a run whose process ended first: a command typed
  // after the restart may have started before it arrived.
  // An INTERRUPTED that is all there is (its run ended before it said that it started) is the subject all the same.
  const counts = notice => (notice.run && notice.kind !== 'NOTE' && notice.status !== REPLACED && notice.status !== INTERRUPTED) || (notice.kind === 'ANSWER' && SAVED_PREVIEW.test(notice.text) && encloses(notice.text));
  const last = notices.findLast(counts);
  // A run with nothing to show is passed over, from its start to its receipt: the panel is about the last of the other
  // notices, that notice's document with that notice's offer. Where there is nothing else, the run is shown.
  const remains = notice => !nothingToShow.has(notice.run);
  const subject = notices.findLast(notice => counts(notice) && remains(notice))
    ?? notices.findLast(notice => notice.kind === 'RECEIPT' && notice.status === INTERRUPTED && remains(notice)) ?? last;
  const answered = subject?.kind === 'ANSWER' ? SAVED_PREVIEW.exec(subject.text)[1] : undefined;
  // What can be done next is said by the notice that happened last: the receipt of a preview, the saved preview
  // shown again, the receipt of a review that no preview follows by itself, or that of a planning that left none. Once
  // anything follows it (a run that starts, another receipt) it is offered no more, unless what followed is passed over.
  const offering = ['ANSWER', 'RECEIPT'].includes(subject?.kind) ? subject : undefined;
  // A saved preview shown again is about its review: that review's status, sessions and report session.
  const run = answered ?? subject?.run;
  const ofRun = notesOf(run);
  const receipt = receiptOf(run);
  const progress = ofRun.findLast(notice => notice.kind === 'PROGRESS');
  const started = ofRun.find(notice => notice.kind === 'STARTED');
  const status = receipt ? receipt.status : run && !answered ? 'RUNNING' : '';
  // Where a run was passed over and nothing happened since, the view says so: what it shows is from before that run
  // and must not be taken for its result. Not where it shows a run that started after that one.
  const startOf = run => notices.findIndex(notice => notice.run === run && notice.kind === 'STARTED');
  const passedOver = last?.run && last.run !== run && startOf(run) < startOf(last.run) ? { run: last.run, status: receiptOf(last.run).status } : undefined;
  // A comment run belongs with the review it acts on: that review's sessions and report stay in view.
  // Any other run stands alone, so a review under way never shows the report of the review before it.
  const reviewRun = SOURCE_REVIEW.exec(receipt?.text.split('\n')[0] ?? '')?.[1] ?? ACTS_ON.exec(started?.text ?? '')?.[1] ?? run;
  const review = reviewRun === run ? receipt : receiptOf(reviewRun);
  const reportSession = REPORT_SESSION.exec(ledgerOf(review?.text ?? ''))?.[1];

  // The document: the saved preview shown again, or the newest report or preview of the run and of the review it
  // acts on, enclosed in a receipt or queued to the review's report session. A receipt that encloses nothing (a
  // comment run that failed before it had a preview) leaves the document as it was: the review's report.
  let document;
  if (answered) document = { head: subject.text.split('\n')[0], markdown: enclosedIn(subject.text), token: subject.id };
  else for (const notice of notices) {
    if (notice.kind !== 'RECEIPT' || (notice.run !== run && notice.run !== reviewRun)) continue;
    const head = notice.text.split('\n')[0];
    const enclosed = enclosedIn(notice.text);
    const queued = REPORT_SESSION.exec(ledgerOf(notice.text))?.[1];
    if (enclosed !== undefined) document = { head, markdown: enclosed, token: notice.id };
    else if (queued) document = { head, session: queued, run: notice.run, token: notice.id };
  }
  // A queued report is read from the session a receipt names, once that session says itself that it is this
  // conversation's and holds the report of that receipt's run: until the host has it, it is looked up, and a
  // session of someone else's, or of another review, is never read. A session the server said is gone is gone,
  // whatever the host still holds of it.
  const gone = id => known[id] === 'missing';
  const holder = document?.session && !gone(document.session) ? source.session(document.session) : undefined;
  const awaited = Boolean(document?.session) && !holder && !gone(document.session);
  if (awaited) needs.add(document.session);
  const held = holder !== undefined && belongs(holder, conversation, document.run);
  const found = document?.markdown ?? (held ? reportIn(entriesOf(document.session)) : '');
  // In a session that holds a report, that report is shown while the notices name no document, and only when it
  // is the report of the review shown, or nothing is known yet of any run (the notices may not be read yet). A
  // status never stands above another review's report.
  const own = !document && conversation !== sessionID && self && (run === undefined || belongs(self, conversation, reviewRun)) ? reportIn(entriesOf(sessionID)) : '';
  const markdown = readable(found || own);
  // A queued report waits in its session's inbox, which the host loads only for the session on screen.
  const inbox = !found && held ? { sessionID: document.session, token: document.token } : undefined;
  // Nor is it said that there is no run before the conversation's notices were read.
  const loading = !markdown && (awaited || (inbox !== undefined && !read[`${inbox.sessionID}:${inbox.token}`]) || (run === undefined && notes !== undefined));

  // Candidates: what the host lists for these runs, what their receipts name, and the report session.
  const stages = new Map();
  for (const notice of new Set([review, receipt])) {
    if (notice) for (const [, role, label, state, id] of ledgerOf(notice.text).matchAll(STAGE)) stages.set(id, { role, label, state });
  }
  const runs = new Set([run, reviewRun]);
  const candidates = new Set(stages.keys());
  if (reportSession) candidates.add(reportSession);
  for (const session of source.sessions()) {
    const azpr = session?.metadata?.azpr;
    if (azpr?.conversation === conversation && azpr.run !== undefined && runs.has(azpr.run)) candidates.add(session.id);
  }
  // What a notice offers goes with the document it encloses: a preview's receipt and a saved preview shown again offer
  // what is done with that preview, and a receipt without one (a review's, or that of a planning that failed or was
  // stopped) offers to plan one. So nothing is ever posted from under a report.
  // `offer` names the notice, so that a row that was picked is acted on only while that notice still offers.
  const checked = offering ? nextOf(offering.metadata, answered ?? reviewRun) : undefined;
  const steps = checked && checked.plan === (blockIn(offering.text)?.[1] !== 'comment') ? checked : undefined;
  // The next round of the review: offered by the same notices, and by the receipt of a run that posted its comments or
  // had nothing to post. Only in the conversation: a review command is refused in one of AZPR's own sessions.
  const round = conversation === sessionID && (subject?.kind === 'ANSWER' || (subject?.kind === 'RECEIPT' && ENDED.includes(subject.status))) ? againOf(subject.metadata, answered ?? reviewRun) : undefined;
  const offered = steps || round ? { ...(steps ?? { review: answered ?? reviewRun, target: aboutOf(subject.metadata.azpr.next), findings: [] }), ...(round ? { again: round } : {}), offer: subject.id } : undefined;
  // A run under way can be stopped, as its STARTED notice says: from that notice until the run's receipt, whatever
  // progress it reports in between. It names its command (the runtime's own word, one of a fixed few) for the
  // question that is asked first, and its notice, like every offer.
  const stoppable = status === 'RUNNING' && started ? stopOf(started.metadata, run) : undefined;
  const halting = stoppable ? { stop: stoppable, command: STARTED_COMMAND.exec(started.text)?.[1] ?? '', offer: started.id } : undefined;
  const rows = [];
  let deleted = 0;
  for (const id of candidates) {
    // The server's word that a session is gone outweighs what the host still holds of it.
    const info = gone(id) ? undefined : source.session(id);
    if (!info) {
      // A finished run names every stage in its receipt; what was deleted since is counted, not listed.
      if (gone(id)) deleted += stages.has(id) ? 1 : 0;
      else needs.add(id);
      continue;
    }
    // A session says itself whose it is: one of another conversation or run is not listed, whatever named it.
    const azpr = info.metadata?.azpr;
    if (!belongs(info, conversation) || !runs.has(azpr.run)) continue;
    if (info.title) titles.set(id, short(info.title));
    const stage = stages.get(id);
    rows.push({
      id,
      label: titles.get(id) ?? (stage ? `${stage.role}${stage.label ? ` ${stage.label}` : ''}` : azpr?.role ?? id),
      // What a receipt says of a stage is its result. Until the run's receipt names it, a session whose model is
      // not at work has finished what it was asked: the host calls that idle, which reads like a fault. (A session
      // a receipt does not name stays "finished": one of a comment run, kept by debug.enabled.)
      state: source.status(id) === 'running' ? 'running' : stage ? stage.state.toLowerCase() : 'finished',
      report: id === reportSession && belongs(info, conversation, reviewRun),
      current: status === 'RUNNING' && azpr.run === run,
    });
  }
  // The report first, then the run under way, then in the order the stages run (sessionOrder).
  rows.sort((a, b) => Number(b.report) - Number(a.report) || Number(b.current) - Number(a.current) || sessionOrder(a.label, b.label));
  return {
    run,
    status,
    progress: status === 'RUNNING' ? progress?.text.replace(/^\[AZPR [a-f0-9]{8}\] PROGRESS — /, '') : undefined,
    // The run that ended last, with nothing to show: what stands below is from before it.
    ...(passedOver ? { passedOver } : {}),
    rows,
    deleted,
    markdown,
    // A report read from its session says its run and status in its own first line; an enclosed document is named by
    // the notice that encloses it.
    documentHead: own || document?.session ? '' : document?.head ?? '',
    // What can be done next: the steps a review or a preview offers, for the review shown, or stopping the run
    // under way. Absent once the run has its receipt, or another notice has followed the one that offers, unless what
    // followed is passed over.
    ...(offered ? { next: offered } : halting ? { next: halting } : {}),
    inbox,
    notices: notes,
    loading,
    needs: [...needs],
  };
}
