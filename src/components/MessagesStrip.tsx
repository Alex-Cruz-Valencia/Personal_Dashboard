"use client";

/**
 * "Needs attention" is only about communication: Slack, work and school mail (Composio) and the
 * personal inbox. Shown when Composio is configured; `?comms=preview` shows it with sample rows.
 *
 * - `MessagesStrip`: the line under the header, one chip per channel plus Waiting on. A chip or
 *   "Show all" opens it in place into a full card of every message; the chips then filter it.
 *   The card lists People first, then Updates (lists, services, bots), each under its count
 *   (`lib/message-class.ts`). Every row shows in one group or the other.
 * - `CalendarAlerts`: conflicts and tight turnarounds, moved into the calendar's own header.
 * - `OverdueChip`: overdue tasks, moved into the task card's header (opens the day review).
 *
 * Row actions: Archive (the whole Gmail conversation, undoable), Mark read (Slack's read cursor), Later (one
 * click = tomorrow morning, ▾ for This afternoon / Tonight / Next week; kept server-side so every device agrees,
 * back marked "Back from Later"; `lib/later.ts`), Make task (Todoist, after a click; on email "Add task and
 * archive" also archives the conversation, undoable). Reply opens the message in its own app; the dashboard
 * never sends. Sample rows only hide in this tab.
 */

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { MessageFull } from "./MessageFull";
import { NewTaskForm } from "./NewTaskForm";
import { Popover } from "./Popover";
import { attentionChips, buildAttention, compactSpan, type AttentionChip, type AttentionItem } from "@/lib/attention";
import { useDismissedConflicts } from "@/lib/conflict-state";
import {
  actionLabel,
  actionsFor,
  channelCounts,
  channelLabel,
  CHANNELS,
  clearSummary,
  sortMessages,
  triageVerdict,
  type Channel,
  type Message,
  type MessageAction,
} from "@/lib/messages";
import { fillTaskFromEmail, gmailLink } from "@/lib/reply-actions";
import { emailTaskTitle, messageTaskTitle } from "@/lib/task-title";
import { reportChange, reportKept } from "@/lib/ai-feedback-client";
import { DEFAULT_PRESET, laterToast, laterUntil, offeredPresets, presetName, returnWhen, type LaterPreset } from "@/lib/later";
import { cancelLater, hideReply, laterReply, showReply, snoozeReply, unsnoozeReply, useHiddenReplyIds, useReturnedIds } from "@/lib/reply-state";
import { setReviewOpen } from "@/lib/review-state";
import { messageKeyAction, plainKey, stepIndex } from "@/lib/shortcuts";
import { KeysHint } from "./SingleKeys";
import type { Theme } from "@/lib/settings";
import { offerUndo, write } from "@/lib/undo";
import type { AgendaEvent, Nudge, Task, Waiting } from "@/lib/types";
import { ChipItems, ConflictCard, WaitingList } from "./AttentionStrip";
import { usePrivacy } from "./Privacy";
import { AI_LINE_NOTE } from "@/lib/llm/summary-guard";
import { CLASS_LABEL, groupByClass } from "@/lib/message-class";

const DONE_WORD: Record<MessageAction, string> = {
  reply: "Replied",
  task: "Task added",
  later: "Put off",
  archive: "Archived",
  read: "Marked read",
};

const OPEN_KEY = "dashboard_messages_open";
/** Marked read or made into a task: off the list until something newer arrives there. */
const DONE_HOURS = 24 * 30;

/** The suggested action's color family, the same hues Clarify uses (`.oc--*`). */
const MSG_OC: Record<MessageAction, string> = { reply: "reply", task: "task", archive: "archive", read: "done", later: "someday" };

/** Each row action's single key (lib/shortcuts.ts), for its button's hint. */
const MSG_KEY: Record<MessageAction, string> = { reply: "R", task: "T", archive: "A", read: "A", later: "L" };

/** The learning loop: was the row's AI suggestion taken, or something else done instead? */
function judge(m: Message, did: MessageAction): void {
  const v = triageVerdict(m, did);
  if (!v) return;
  if ("kept" in v) reportKept();
  else reportChange({ source: "triage", ...v });
}

/** The hide/snooze id: the personal inbox shares the reply queue's ids, others use their key. */
const hideId = (m: Message) => (m.channel === "personal" ? m.sourceId : m.key);

async function postAction(m: Message, action: "archive" | "unarchive" | "read"): Promise<string | null> {
  try {
    const res = await fetch("/api/messages/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel: m.channel, action, sourceId: m.sourceId, ...(m.threadId ? { threadId: m.threadId } : {}) }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error || `That didn't go through (${res.status}).`;
  } catch {
    return "Couldn't reach the dashboard. Check the connection and try again.";
  }
}

/** The hide ids of every row in this message's conversation (just its own without a thread). */
function threadIds(messages: Message[], m: Message): string[] {
  if (!m.threadId) return [hideId(m)];
  return messages.filter((x) => x.channel === m.channel && x.threadId === m.threadId).map(hideId);
}

/** Whether the card was left open, per browser. Storage can be blocked; then it starts closed. */
function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

function saveOpen(open: boolean) {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    /* A blocked store only means it starts closed next time. */
  }
}

export function MessagesStrip({
  messages,
  waiting,
  nudges,
  aiDraft,
  theme,
  canTask,
  todayIso,
  timeZone,
  dayStart,
  use24 = false,
  widget = false,
  channels = [],
}: {
  /** The dashboard's zone and day start: Later's return times are in the viewer's day. */
  timeZone: string;
  dayStart: number;
  use24?: boolean;
  /** The channels that were read this render; with nothing waiting, each shows as a clear chip. */
  channels?: Channel[];
  /** In the widgets layout: always the open card (the widget's size decides how much shows), no Collapse. */
  widget?: boolean;
  messages: Message[];
  /** Todoist is connected: "Make task" is offered. */
  canTask: boolean;
  todayIso: string;
  waiting: Waiting[];
  nudges: Record<string, Nudge>;
  aiDraft: boolean;
  theme: Theme;
}) {
  const snoozed = useHiddenReplyIds();
  const returned = useReturnedIds();
  const [laterAt, setLaterAt] = useState<{ m: Message; rect: DOMRect } | null>(null);
  // The clock Later's tooltip and menu read; kept current every few minutes, not every render.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  // Privacy mode: the counts per channel are the whole story; rows and Waiting on stay closed.
  const privacy = usePrivacy();
  const [cleared, setCleared] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<Channel | "all">("all");
  const [waitingAt, setWaitingAt] = useState<HTMLElement | null>(null);
  const [tasking, setTasking] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const setError = (key: string, msg: string | null) =>
    setErrors((e) => {
      const next = { ...e };
      if (msg) next[key] = msg;
      else delete next[key];
      return next;
    });
  // Restore after hydration, so the server and first client render agree.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (readOpen()) setExpanded(true);
  }, []);

  // Rows back from Later lead the list, marked, then everything newest first.
  const sorted = sortMessages(messages.filter((m) => !cleared.has(m.key) && !snoozed.has(hideId(m))));
  const live = [...sorted.filter((m) => returned.has(hideId(m))), ...sorted.filter((m) => !returned.has(hideId(m)))];
  const stillWaiting = waiting.filter((w) => !snoozed.has(w.id));
  const counts = channelCounts(live);
  // Clearing the last message in this tab settles the bar once; a page that loads clear just shows it.
  const total = live.length + stillWaiting.length;
  const [prevTotal, setPrevTotal] = useState(total);
  const [justCleared, setJustCleared] = useState(false);
  if (total !== prevTotal) {
    setPrevTotal(total);
    setJustCleared(total === 0 && prevTotal > 0);
  }
  // A filter whose channel just emptied falls back to everything.
  const shownFilter = filter === "all" || counts.some((c) => c.channel === filter) ? filter : "all";

  const toggle = (next: boolean) => {
    setExpanded(next);
    saveOpen(next);
  };
  /** A chip filters the open card, or opens it on that channel; the active chip closes it again. */
  const pick = (f: Channel | "all") => {
    if (privacy) return;
    if (expanded && shownFilter === f) return toggle(false);
    setFilter(f);
    if (!expanded) toggle(true);
  };

  /** Sample rows only hide in this tab: nothing real to change. */
  const clearPreview = (m: Message, action: MessageAction) => {
    setCleared((s) => new Set(s).add(m.key));
    offerUndo(`${DONE_WORD[action]} (sample, nothing changed): ${m.from}`, async () =>
      setCleared((s) => {
        const next = new Set(s);
        next.delete(m.key);
        return next;
      }),
    );
  };

  /** Later: hidden until the preset's time, on every device (sample rows only in this browser). */
  const putOff = (m: Message, preset: LaterPreset) => {
    setLaterAt(null);
    const id = hideId(m);
    const now = Date.now();
    const until = laterUntil(preset, now, timeZone, dayStart);
    void laterReply(id, until, !m.preview);
    const text = laterToast(m.from, until, now, timeZone, use24);
    offerUndo(m.preview ? `${text} (sample, nothing changed)` : text, () => cancelLater(id));
  };

  /** After "Add task and archive": the task is in Todoist, now the conversation leaves the inbox. */
  const archiveAfterTask = async (m: Message) => {
    if (m.preview) {
      setCleared((s) => new Set(s).add(m.key));
      offerUndo(`Task added; archived (sample, nothing changed): ${m.from}`, async () =>
        setCleared((s) => {
          const next = new Set(s);
          next.delete(m.key);
          return next;
        }),
      );
      return;
    }
    const ids = threadIds(messages, m);
    ids.forEach(hideReply);
    const failed = await postAction(m, "archive");
    if (failed) {
      ids.forEach(showReply);
      setError(m.key, `The task was added, but archiving didn't go through: ${failed}`);
      return;
    }
    offerUndo(`Task added and email archived: ${m.from}`, async () => {
      await write("/api/messages/action", "POST", {
        channel: m.channel,
        action: "unarchive",
        sourceId: m.sourceId,
        ...(m.threadId ? { threadId: m.threadId } : {}),
      });
      ids.forEach(showReply);
    });
  };

  const act = async (m: Message, action: MessageAction) => {
    if (action === "later") return putOff(m, DEFAULT_PRESET);
    if (m.preview) return clearPreview(m, action);
    const id = hideId(m);
    setError(m.key, null);
    if (action === "task") return setTasking((k) => (k === m.key ? null : m.key));
    if (action !== "archive" && action !== "read") return;
    // Archive takes the whole conversation, so its other rows go with it.
    const ids = action === "archive" ? threadIds(messages, m) : [id];
    ids.forEach(hideReply); // at once; the write follows
    const failed = await postAction(m, action);
    if (failed) {
      ids.forEach(showReply);
      setError(m.key, failed);
      return;
    }
    judge(m, action);
    if (action === "archive") {
      offerUndo(`Archived: ${m.from}`, async () => {
        await write("/api/messages/action", "POST", {
          channel: m.channel,
          action: "unarchive",
          sourceId: m.sourceId,
          ...(m.threadId ? { threadId: m.threadId } : {}),
        });
        ids.forEach(showReply);
      });
    } else {
      // Slack has no "mark unread" through Composio's allowed tools, so undo only brings the row back.
      snoozeReply(id, DONE_HOURS);
      offerUndo(`Marked read in Slack: ${m.from}`, async () => {
        unsnoozeReply(id);
        showReply(id);
      });
    }
  };

  if (!total) return <MessagesClear channels={channels} widget={widget} settle={justCleared} />;

  const open = (widget || expanded) && live.length > 0 && !privacy;
  return (
    <section className={`attn msgs${open ? " msgs--open" : ""}`} aria-label="Messages">
      {open ? (
        // Open: the counts would repeat the list below, so the chips become a quiet tab row.
        <div className="msgs__bar msgs__bar--open">
          <h2 className="attn__title">Messages</h2>
          <div className="msgs__tabs" role="group" aria-label="Show channel">
            {[{ channel: "all" as const, count: live.length }, ...counts].map((c) => (
              <button
                key={c.channel}
                type="button"
                aria-pressed={shownFilter === c.channel}
                className={`msgs__tab${shownFilter === c.channel ? " msgs__tab--on" : ""}`}
                onClick={() => pick(c.channel)}
              >
                {c.channel === "all" ? null : <ChannelLogo channel={c.channel} />}
                {c.channel === "all" ? "All" : CHANNELS.find((x) => x.id === c.channel)?.short}
                <span className="msgs__tab-n">{c.count}</span>
              </button>
            ))}
          </div>
        {stillWaiting.length ? (
          <button
            type="button"
            className="msgs__waiting"
            aria-haspopup="dialog"
            onClick={(e) => setWaitingAt(e.currentTarget)}
          >
            <span>
              Waiting on {stillWaiting.length}
            </span>
          </button>
        ) : null}
          {widget ? null : (
            <button type="button" className="msgs__all" aria-expanded aria-controls="msgs-list" onClick={() => toggle(false)}>
              Collapse
            </button>
          )}
        </div>
      ) : (
        <div className="msgs__bar">
          <h2 className="attn__title">Messages</h2>
          <ul className="attn__list">
            {counts.map((c) => (
              <li key={c.channel}>
                <button
                  type="button"
                  className={`attn__chip msgs__chip msgs__chip--${c.channel}`}
                  aria-expanded={privacy ? undefined : false}
                  aria-controls={privacy ? undefined : "msgs-list"}
                  disabled={privacy}
                  onClick={() => pick(c.channel)}
                >
                  <ChannelLogo channel={c.channel} />
                  <span className="msgs__chip-label">{CHANNELS.find((x) => x.id === c.channel)?.short}</span>
                  <span className="attn__count msgs__chip-n">{c.count}</span>
                </button>
              </li>
            ))}
            {stillWaiting.length ? (
              <li>
                <button
                  type="button"
                  className="attn__chip attn__chip--waiting msgs__chip"
                  aria-haspopup={privacy ? undefined : "dialog"}
                  disabled={privacy}
                  onClick={(e) => setWaitingAt(e.currentTarget)}
                >
                  <span className="msgs__chip-label">Waiting on</span>
                  <span className="attn__count msgs__chip-n">{stillWaiting.length}</span>
                </button>
              </li>
            ) : null}
          </ul>
          {live.length && !privacy ? (
            <button type="button" className="msgs__all" aria-expanded={false} aria-controls="msgs-list" onClick={() => toggle(true)}>
              Show all {live.length}
            </button>
          ) : null}
        </div>
      )}
      {open ? (
        <MessageList
          messages={groupByClass(live.filter((m) => shownFilter === "all" || m.channel === shownFilter)).flatMap((g) => g.rows)}
          ai={aiDraft}
          onAction={act}
          canTask={canTask}
          tasking={tasking}
          errors={errors}
          todayIso={todayIso}
          returned={returned}
          laterTitle={`Back ${returnWhen(laterUntil(DEFAULT_PRESET, now, timeZone, dayStart), now, timeZone, use24)}`}
          onLaterMenu={(m, rect) => {
            setNow(Date.now());
            setLaterAt((at) => (at?.m.key === m.key ? null : { m, rect }));
          }}
          onTaskDone={(m, archive) => {
            judge(m, "task");
            setTasking(null);
            if (archive && m.channel !== "slack") return void archiveAfterTask(m);
            if (m.preview) return clearPreview(m, "task");
            snoozeReply(hideId(m), DONE_HOURS);
            offerUndo(`Task added; ${m.from} is off the list`, async () => unsnoozeReply(hideId(m)));
          }}
        />
      ) : null}
      {laterAt ? (
        <LaterMenu
          m={laterAt.m}
          now={now}
          anchor={laterAt.rect}
          theme={theme}
          timeZone={timeZone}
          dayStart={dayStart}
          use24={use24}
          onPick={(p) => putOff(laterAt.m, p)}
          onClose={() => setLaterAt(null)}
        />
      ) : null}
      {waitingAt && stillWaiting.length && !privacy ? (
        <WaitingList waiting={stillWaiting} nudges={aiDraft ? nudges : {}} anchorEl={waitingAt} theme={theme} onClose={() => setWaitingAt(null)} />
      ) : null}
    </section>
  );
}

/**
 * Nothing waiting: one quiet line beside the heading — a small check, "All clear", and the channels
 * that were read, as plain text. No chips or logos: with nothing to act on, the bar should recede.
 * It keeps the bar's height so the page doesn't jump. A taller widget also says it in its body.
 */
function MessagesClear({ channels, widget, settle }: { channels: Channel[]; widget: boolean; settle: boolean }) {
  const summary = clearSummary(channels);
  const names = channels.map((c) => CHANNELS.find((x) => x.id === c)?.short).filter(Boolean);
  const who = names.length ? (
    <span className="msgs__who" aria-hidden="true">
      {names.join(" · ")}
    </span>
  ) : null;
  return (
    <section className={`attn msgs msgs--clear${settle ? " msgs--settle" : ""}`} aria-label="Messages">
      <div className="msgs__bar">
        <h2 className="attn__title">Messages</h2>
        <p className="msgs__allclear" role="status">
          <span className="msgs__allmark" aria-hidden="true">
            <CheckMark />
          </span>
          <span aria-hidden="true">All clear</span>
          {who}
          <span className="msgs__sr">{summary}</span>
        </p>
      </div>
      {widget ? (
        <div className="msgs__body msgs__calm" aria-hidden="true">
          <span className="msgs__calm-mark">
            <CheckMark />
          </span>
          <span className="msgs__calm-text">Nothing waiting on you</span>
          {who}
        </div>
      ) : null}
    </section>
  );
}

/** A small check, drawn as a stroke so the settle can draw it in. Decorative. */
function CheckMark() {
  return (
    <svg className="msgs__check" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
      <path d="M2.5 6.4 5 8.8l4.5-5.3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
    </svg>
  );
}

/** Reply wears the service it opens: Slack in the dashboard's grape, Gmail in its accent. */
const replyClass = (c: Channel) => (c === "slack" ? "msgs__reply msgs__reply--slack" : "msgs__reply msgs__reply--gmail");

/** The channel's service logo (Slack, or Gmail for the three inboxes) in the summary chips and tabs. Decorative. */
function ChannelLogo({ channel }: { channel: Channel }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a 16px static icon; next/image adds nothing here
    <img className="msgs__chip-logo" src={channel === "slack" ? "/icons/slack.png" : "/icons/gmail.svg"} alt="" width={16} height={16} />
  );
}

/**
 * The service's own logo on its Reply button, on a small white tile so the full-color mark reads
 * on the button's fill in every theme. Decorative: the label already names the service.
 */
function ServiceMark({ channel }: { channel: Channel }) {
  return (
    <span className="msgs__logo" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 12px static icon; next/image adds nothing here */}
      <img src={channel === "slack" ? "/icons/slack.png" : "/icons/gmail.svg"} alt="" width={12} height={12} />
    </span>
  );
}

/** Every message as a row in the open card, most urgent first. */
function MessageList({
  messages,
  ai,
  onAction,
  canTask,
  tasking,
  errors,
  todayIso,
  returned,
  laterTitle,
  onLaterMenu,
  onTaskDone,
}: {
  /** Hide ids back from Later: marked on their row. */
  returned: ReadonlySet<string>;
  /** Where one click on Later sends it, for the button's tooltip. */
  laterTitle: string;
  onLaterMenu: (m: Message, rect: DOMRect) => void;
  messages: Message[];
  ai: boolean;
  onAction: (m: Message, a: MessageAction) => void;
  canTask: boolean;
  /** The row whose "Make task" form is open. */
  tasking: string | null;
  errors: Record<string, string>;
  todayIso: string;
  /** The task was added; `archive` when it was "Add task and archive". */
  onTaskDone: (m: Message, archive: boolean) => void;
}) {
  // The rows opened to their whole message: the card's second level. Several can be open.
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const toggleRead = (key: string) =>
    setRead((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const available = (m: Message) => actionsFor(m.channel).filter((a) => a !== "task" || canTask || m.preview);
  // People first, then Updates (R39). `messages` arrives in this order already, so J/K and the
  // row index below follow what's on screen. Headings only once there is something to tell apart.
  const groups = groupByClass(messages);
  const heads = groups.some((g) => g.group === "updates");

  // Keys (lib/shortcuts.ts) count only inside the open card: J / K walk the rows, a letter acts on
  // the row with focus through the same handlers as its buttons. Rows are found in the DOM so the
  // order is what's on screen.
  const body = useRef<HTMLDivElement>(null);
  const rowEls = () => [...(body.current?.querySelectorAll<HTMLElement>(".msgs__main--toggle") ?? [])];
  const focusRow = (i: number) => {
    const el = rowEls()[i];
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const key = plainKey(e, target);
    if (!key || target.closest(".msgs__task")) return; // the task form's chips are its own
    const li = target.closest<HTMLElement>("li[data-key]");
    const m = li ? messages.find((x) => x.key === li.dataset.key) : undefined;
    const action = m ? messageKeyAction(key, m.channel, available(m)) : key === "j" || key === "k" ? (key === "j" ? "next" : "prev") : null;
    if (!action) return;
    e.preventDefault();
    e.stopPropagation(); // J here is "next", not the calendar's Join
    const at = m ? messages.indexOf(m) : -1;
    if (action === "next" || action === "prev") return focusRow(stepIndex(at, action === "next" ? 1 : -1, messages.length));
    if (!m) return;
    if (action === "open") return toggleRead(m.key);
    if (action === "reply") return li?.querySelector<HTMLElement>(".msgs__acts .msgs__reply")?.click();
    onAction(m, action);
    // Archive and Later take the row away: focus lands on the one that took its place.
    if (action !== "task") window.setTimeout(() => focusRow(Math.min(at, rowEls().length - 1)), 0);
  };

  const actions = (m: Message) =>
    available(m)
      .map((a) =>
        a === "reply" && !m.preview ? (
          <a key={a} className={`rq__btn ${replyClass(m.channel)}`} href={m.url ?? gmailLink(m.sourceId)} target="_blank" rel="noreferrer" aria-keyshortcuts={MSG_KEY[a]} title={`${actionLabel(m.channel, a)} (${MSG_KEY[a]})`} onClick={() => judge(m, "reply")}>
            <ServiceMark channel={m.channel} />
            {actionLabel(m.channel, a)}
          </a>
        ) : a === "later" ? (
          // One click puts it off until tomorrow morning; the caret offers the other times.
          <span key={a} className="msgs__later">
            <button type="button" className="rq__btn msgs__later-main" title={`${laterTitle} (L)`} aria-keyshortcuts="L" onClick={() => onAction(m, a)}>
              {actionLabel(m.channel, a)}
            </button>
            <button
              type="button"
              className="rq__btn msgs__later-more"
              aria-label={`Later for ${m.from}: pick a time`}
              aria-haspopup="dialog"
              onClick={(e) => onLaterMenu(m, e.currentTarget.getBoundingClientRect())}
            >
              <span aria-hidden="true">▾</span>
            </button>
          </span>
        ) : (
          <button
            key={a}
            type="button"
            className={`rq__btn${a === "reply" ? ` ${replyClass(m.channel)}` : ""}`}
            aria-expanded={a === "task" ? tasking === m.key : undefined}
            aria-keyshortcuts={MSG_KEY[a]}
            title={`${actionLabel(m.channel, a)} (${MSG_KEY[a]})`}
            onClick={() => onAction(m, a)}
          >
            {a === "reply" ? <ServiceMark channel={m.channel} /> : null}
            {actionLabel(m.channel, a)}
          </button>
        ),
      );
  return (
    <div className="msgs__body" id="msgs-list" ref={body} data-keyscope="messages" onKeyDown={onKeyDown}>
      {groups.map((g) => (
      <div key={g.group} className={`msgs__group msgs__group--${g.group}`}>
      {heads ? (
        <h3 className="msgs__group-head">
          {CLASS_LABEL[g.group]} <span className="msgs__group-n">{g.rows.length}</span>
        </h3>
      ) : null}
      <ul className="msgs__rows" aria-label={heads ? `${CLASS_LABEL[g.group]}, ${g.rows.length}` : undefined}>
        {g.rows.map((m) => {
          const isOpen = read.has(m.key);
          return (
          <li key={m.key} data-key={m.key} className={`msgs__row msgs__row--${m.channel}${isOpen ? " msgs__row--read" : ""}`}>
            <div
              className="msgs__main msgs__main--toggle"
              role="button"
              tabIndex={0}
              aria-expanded={isOpen}
              aria-controls={`mfull-${m.key}`}
              aria-label={`${isOpen ? "Close" : "Read"} the full message from ${m.from}: ${m.where}`}
              onClick={() => {
                // Selecting text in the row shouldn't fold it.
                if (window.getSelection()?.toString()) return;
                toggleRead(m.key);
              }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleRead(m.key);
                }
              }}
            >
              <div className="msgs__meta">
                <span className="msgs__ch" title={channelLabel(m.channel)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a 14px static icon; next/image adds nothing here */}
                  <img className="msgs__ch-icon" src={m.channel === "slack" ? "/icons/slack.png" : "/icons/gmail.svg"} alt="" width={14} height={14} />
                  {m.channel === "slack" ? "Slack" : CHANNELS.find((x) => x.id === m.channel)?.short}
                </span>
                <span className="msgs__from">{m.from}</span>
                <span className="msgs__where">{m.where}</span>
                <span className="msgs__age">{m.age}</span>
                {returned.has(hideId(m)) ? <span className="msgs__back">Back from Later</span> : null}
              </div>
              {isOpen ? null : <p className="msgs__text">{m.text}</p>}
              {ai && m.suggestion ? (
                <p className="msgs__sug">
                  <span className="msgs__sug-kicker" title={AI_LINE_NOTE}>
                    <span aria-hidden="true">AI</span>
                    <span className="msgs__sr">{AI_LINE_NOTE}:</span>
                  </span>{" "}
                  {m.suggestion.summary ? <span className="msgs__sum">{m.suggestion.summary}</span> : null}
                  {m.suggestion.action !== "leave" ? (
                    <>
                      {m.suggestion.summary ? <span aria-hidden="true"> · </span> : null}
                      <span>
                        Suggested{" "}
                        <strong className={`msgs__sug-act oc oc--${MSG_OC[m.suggestion.action]}`}>
                          {actionLabel(m.channel, m.suggestion.action).replace(/ in (Gmail|Slack)$/, "")}
                        </strong>
                        {m.suggestion.reason ? `: ${m.suggestion.reason}` : null}
                      </span>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
            <div className="msgs__acts">{actions(m)}</div>
            {isOpen ? (
              <div className="msgs__full" id={`mfull-${m.key}`}>
                <MessageFull m={m} url={m.url ?? (m.channel === "personal" && !m.preview ? gmailLink(m.sourceId) : undefined)} actions={actions(m)} />
              </div>
            ) : null}
            {errors[m.key] ? (
              <p className="msgs__err" role="alert">
                {errors[m.key]}
              </p>
            ) : null}
            {tasking === m.key ? (
              <div className="msgs__task rq__draft rq__task">
                <NewTaskForm
                  todayIso={todayIso}
                  initial={{
                    // Named for the work, never "Reply to …": a Slack message's first sentence, an email's subject.
                    content: m.channel === "slack" ? messageTaskTitle(m.text, m.where) : emailTaskTitle({ subject: m.where }),
                    // A link back to the email (or Slack thread) it came from.
                    description: [
                      `From ${m.from} (${channelLabel(m.channel)}): ${m.where}`,
                      m.url ?? (m.channel === "personal" && !m.preview ? gmailLink(m.sourceId) : undefined),
                    ]
                      .filter(Boolean)
                      .join("\n"),
                  }}
                  submitLabel={m.channel === "slack" ? "Add to Todoist" : "Add task and archive"}
                  altLabel={m.channel === "slack" ? undefined : "Add task only"}
                  // A personal email can be read for its real task (work, school and Slack only have the preview).
                  onFill={ai && m.channel === "personal" && !m.preview ? () => fillTaskFromEmail(m.sourceId, todayIso) : undefined}
                  autoFill={ai && m.channel === "personal" && !m.preview}
                  onCancel={() => onAction(m, "task")}
                  onAdded={(how) => onTaskDone(m, how === "main")}
                />
              </div>
            ) : null}
          </li>
          );
        })}
      </ul>
      </div>
      ))}
      <KeysHint scope="messages" className="msgs__keys" />
      {messages.some((m) => m.preview) ? (
        <p className="msgs__foot">Sample rows stand in for Slack, work and school until Composio is connected.</p>
      ) : null}
    </div>
  );
}

/** Later's other times, each with the real time it comes back. Reuses the resolve card's rows. */
function LaterMenu({
  m,
  now,
  anchor,
  theme,
  timeZone,
  dayStart,
  use24,
  onPick,
  onClose,
}: {
  m: Message;
  now: number;
  anchor: DOMRect;
  theme: Theme;
  timeZone: string;
  dayStart: number;
  use24: boolean;
  onPick: (p: LaterPreset) => void;
  onClose: () => void;
}) {
  return (
    <Popover anchor={anchor} theme={theme} onClose={onClose} ariaLabel={`Later: ${m.from}`} className="resolve msgs__latermenu">
      <p className="resolve__title">Bring it back</p>
      <ul className="resolve__events">
        {offeredPresets(now, timeZone).map((p) => (
          <li key={p}>
            <button type="button" className="resolve__event resolve__event--pick" onClick={() => onPick(p)}>
              <span className="resolve__pick">{presetName(p)}</span>
              <span className="resolve__when">{returnWhen(laterUntil(p, now, timeZone, dayStart), now, timeZone, use24)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="resolve__detail">Hidden on every device until then. Nothing changes in {m.channel === "slack" ? "Slack" : "Gmail"}.</p>
    </Popover>
  );
}

/** Conflicts and tight turnarounds, as chips in the calendar's header. Same resolve card as before. */
export function CalendarAlerts({
  agenda,
  okShared,
  nowHour,
  todayIso,
  theme,
  use24,
}: {
  agenda: AgendaEvent[];
  okShared: string[];
  nowHour: number;
  todayIso: string;
  theme: Theme;
  use24: boolean;
}) {
  const ok = useDismissedConflicts(okShared);
  const [picking, setPicking] = useState<{ chip: AttentionChip; el: HTMLElement } | null>(null);
  const [resolving, setResolving] = useState<{ item: AttentionItem; el: HTMLElement } | null>(null);
  const items = buildAttention({ agenda, tasks: [], replies: [], nowHour, todayIso }).filter(
    (it) => (it.kind === "conflict" || it.kind === "tight" || it.kind === "run") && !(it.okKey && ok.has(it.okKey)),
  );
  if (!items.length) return null;
  return (
    <div className="vcal__alerts">
      {attentionChips(items).map((chip) => (
        <button
          key={chip.id}
          type="button"
          className={`attn__chip attn__chip--${chip.kind} vcal__alert`}
          aria-haspopup="dialog"
          title={chip.items.map((it) => it.title).join("; ")}
          onClick={(e) => {
            if (chip.items.length > 1) setPicking({ chip, el: e.currentTarget });
            else setResolving({ item: chip.items[0], el: e.currentTarget });
          }}
        >
          <span>
            <span className="attn__count">{chip.count}</span> {chip.label}
            {chip.items[0].span ? ` ${compactSpan(chip.items[0].span.start, chip.items[0].span.end, use24)}` : null}
          </span>
        </button>
      ))}
      {picking ? (
        <ChipItems
          chip={picking.chip}
          anchorEl={picking.el}
          theme={theme}
          onPick={(item) => {
            setResolving({ item, el: picking.el });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {resolving ? <ConflictCard item={resolving.item} anchorEl={resolving.el} theme={theme} use24={use24} onClose={() => setResolving(null)} /> : null}
    </div>
  );
}

/** Overdue tasks, as one chip in the task card's header; it opens the day review like before. */
export function OverdueChip({ tasks }: { tasks: Task[] }) {
  const privacy = usePrivacy();
  const n = tasks.filter((t) => (t.overdueDays ?? 0) > 0).length;
  if (!n) return null;
  return (
    <button type="button" className="attn__chip attn__chip--overdue card__alert" disabled={privacy} onClick={() => setReviewOpen(true)}>
      <span>
        <span className="attn__count">{n}</span> overdue
      </span>
    </button>
  );
}
