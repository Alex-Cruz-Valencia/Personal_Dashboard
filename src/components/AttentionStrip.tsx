"use client";

import { useRef, useState } from "react";
import { DraftGaps } from "./DraftGaps";
import { findPlaceholders } from "@/lib/draft-placeholders";
import { attentionChips, buildAttention, compactSpan, type AttentionChip, type AttentionItem } from "@/lib/attention";
import type { DeadlineRisk } from "@/lib/deadline-risk";
import { dismissConflict, useDismissedConflicts } from "@/lib/conflict-state";
import { formatHour } from "@/lib/format";
import { snoozeReply, unsnoozeReply, useHiddenReplyIds } from "@/lib/reply-state";
import { setReviewOpen } from "@/lib/review-state";
import type { Theme } from "@/lib/settings";
import { offerUndo } from "@/lib/undo";
import { seedTriage } from "@/lib/reply-actions";
import type { AgendaEvent, Nudge, Reply, Task, TriageSuggestion, Waiting } from "@/lib/types";
import { useEventDetail } from "./EventDetail";
import { Popover } from "./Popover";
import { ReplyQueue } from "./ReplyQueue";
import { usePrivacy } from "./Privacy";

const TARGETS: Record<AttentionItem["target"], string> = {
  arc: ".dayarc, .vcal",
  tasks: ".column--tasks",
  replies: ".column--replies",
};

function jump(target: AttentionItem["target"]) {
  const el = document.querySelector(TARGETS[target]);
  if (!el) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
}

/**
 * "What did I miss?" — the first thing under the header. Only things that
 * need you; when there are none it says so in one quiet line. Reply items open
 * the emails themselves, with actions; the rest jump to their card.
 */
export function AttentionStrip({
  agenda,
  tasks,
  replies,
  waiting = [],
  triage = {},
  nudges = {},
  okShared = [],
  nowHour,
  theme,
  aiDraft,
  canTask,
  todayIso,
  use24,
  incomplete = false,
  atRisk = [],
}: {
  use24: boolean;
  /** A source is down, so an empty list doesn't mean everything is clear. */
  incomplete?: boolean;
  /** Deadlines at risk (`deadlineRisk`), rolled up next to overdue. */
  atRisk?: DeadlineRisk[];
  aiDraft: boolean;
  canTask: boolean;
  todayIso: string;
  agenda: AgendaEvent[];
  tasks: Task[];
  replies: Reply[];
  /** Sent emails nobody has answered yet. */
  waiting?: Waiting[];
  /** Background AI triage, by message id. */
  triage?: Record<string, TriageSuggestion | null>;
  /** Background follow-up suggestions, by Waiting on thread id. */
  nudges?: Record<string, Nudge>;
  /** Conflicts marked "It's fine" today on any device. */
  okShared?: string[];
  nowHour: number;
  theme: Theme;
}) {
  // Background results go into the queue's cache before anything opens.
  if (aiDraft) seedTriage(triage);
  const hidden = useHiddenReplyIds();
  const okConflicts = useDismissedConflicts(okShared);
  const [open, setOpen] = useState<{ item: AttentionItem; anchor: DOMRect } | null>(null);
  // Privacy mode: the reply queue, Waiting on and the day review would show (and load) the details.
  const privacy = usePrivacy();
  const [resolving, setResolving] = useState<{ item: AttentionItem; el: HTMLElement } | null>(null);
  const [picking, setPicking] = useState<{ chip: AttentionChip; el: HTMLElement } | null>(null);
  const [waitingAt, setWaitingAt] = useState<HTMLElement | null>(null);

  const live = replies.filter((r) => !r.id || !hidden.has(r.id));
  // "Later" and "Done" hide a sent thread with the same snooze replies use; nothing touches Gmail.
  const stillWaiting = waiting.filter((w) => !hidden.has(w.id));
  const items = buildAttention({ agenda, tasks, replies: live, waiting: stillWaiting, nowHour, todayIso, atRisk }).filter(
    (it) => !it.okKey || !okConflicts.has(it.okKey),
  );

  // The popover's list follows the live data, so an email dealt with leaves it.
  const queue = open?.item.replyIds
    ? live.filter((r) => r.id && open.item.replyIds?.includes(r.id))
    : [];

  if (items.length === 0) {
    if (incomplete) return null;
    return (
      <section className="attn attn--clear" aria-label="Needs attention">
        <span className="attn__clear">Nothing missed. Overdue tasks, conflicts and replies are all clear.</span>
      </section>
    );
  }
  return (
    <section className="attn" aria-label="Needs attention">
      <h2 className="attn__title">Needs attention</h2>
      <ul className="attn__list">
        {attentionChips(items).map((chip) => {
          const first = chip.items[0];
          const about = chip.items.length === 1 ? first.detail : chip.items.map((it) => it.title).join("; ");
          return (
            <li key={chip.id}>
              <button
                type="button"
                className={`attn__chip attn__chip--${chip.kind}`}
                title={about}
                aria-label={`${chip.count} ${chip.label}. ${about}`}
                aria-haspopup={first.replyIds?.length || first.events || first.waitingIds ? "dialog" : undefined}
                onClick={(e) => {
                  if (privacy && (first.kind === "waiting" || first.replyIds?.length || first.kind === "overdue")) return;
                  if (first.kind === "waiting") setWaitingAt(e.currentTarget);
                  else if (first.replyIds?.length) setOpen({ item: first, anchor: e.currentTarget.getBoundingClientRect() });
                  else if (first.kind === "overdue") setReviewOpen(true);
                  else if (chip.items.length > 1) setPicking({ chip, el: e.currentTarget });
                  else if (first.events && first.okKey) setResolving({ item: first, el: e.currentTarget });
                  else jump(first.target);
                }}
              >
                <span>
                  <span className="attn__count">{chip.count}</span> {chip.label}
                  {first.span ? ` ${compactSpan(first.span.start, first.span.end, use24)}` : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && queue.length > 0 ? (
        <ReplyQueue
          title={open.item.title}
          replies={queue}
          anchor={open.anchor}
          theme={theme}
          aiDraft={aiDraft}
          canTask={canTask}
          todayIso={todayIso}
          onClose={() => setOpen(null)}
        />
      ) : null}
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
      {waitingAt && stillWaiting.length ? (
        <WaitingList waiting={stillWaiting} nudges={aiDraft ? nudges : {}} anchorEl={waitingAt} theme={theme} onClose={() => setWaitingAt(null)} />
      ) : null}
      {resolving ? (
        <ConflictCard item={resolving.item} anchorEl={resolving.el} theme={theme} use24={use24} onClose={() => setResolving(null)} />
      ) : null}
    </section>
  );
}

/** "Later" brings a thread back after this long; "Done" outlasts the three weeks it would show. */
const LATER_HOURS = 72;
const DONE_HOURS = 24 * 30;

/** Sent emails waiting on an answer: open the thread, follow up, look again later, or let it go. */
export function WaitingList({
  waiting,
  nudges,
  anchorEl,
  theme,
  onClose,
}: {
  waiting: Waiting[];
  /** Background suggestions by thread id; a thread without one just shows its buttons. */
  nudges: Record<string, Nudge>;
  anchorEl: HTMLElement;
  theme: Theme;
  onClose: () => void;
}) {
  const [anchor] = useState(() => anchorEl.getBoundingClientRect());
  const [writing, setWriting] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const hide = (w: Waiting, hours: number, text: string) => {
    snoozeReply(w.id, hours);
    offerUndo(text, async () => unsnoozeReply(w.id));
  };
  const done = (w: Waiting) => hide(w, DONE_HOURS, `No longer waiting: ${w.subject}`);
  return (
    <Popover anchor={anchor} theme={theme} onClose={onClose} hold={edited} ariaLabel="Waiting on others" className="resolve waitlist">
      <p className="resolve__title">Waiting on others</p>
      <p className="resolve__detail">Sent by you, no answer yet. Later and Done only hide it here.</p>
      <ul className="waitlist__rows">
        {waiting.map((w) => {
          const n = nudges[w.id];
          return (
            <li key={w.id} className="waitlist__row">
              <a className="waitlist__open" href={w.url} target="_blank" rel="noopener noreferrer" title="Open in Gmail">
                <span className="waitlist__to">{w.to}</span>
                <span className="waitlist__subject">{w.subject}</span>
              </a>
              <span className="waitlist__days">{w.days}d</span>
              <span className="waitlist__acts">
                <button type="button" className="waitlist__btn" onClick={() => hide(w, LATER_HOURS, `Hidden for 3 days: ${w.subject}`)}>
                  Later
                </button>
                <button type="button" className="waitlist__btn" onClick={() => done(w)}>
                  Done
                </button>
              </span>
              {n ? (
                <div className={`rq__ai waitlist__ai rq__ai--${n.action === "nudge" ? "reply" : "leave"}`}>
                  <span className="rq__ai-text">
                    <span className="rq__ai-kicker">Suggested:</span>{" "}
                    <strong>{n.action === "nudge" ? "Follow up" : "Let it go"}</strong>
                    {n.reason ? <span className="rq__ai-why"> · {n.reason}</span> : null}
                  </span>
                  {n.action === "let_go" ? (
                    <button type="button" className="rq__btn rq__btn--sm" onClick={() => done(w)}>
                      Done
                    </button>
                  ) : w.lastId && writing !== w.id ? (
                    <button type="button" className="rq__btn rq__btn--sm" onClick={() => { setWriting(w.id); setEdited(false); }}>
                      {n.draft ? "Review follow-up" : "Write follow-up"}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {n?.action === "nudge" && writing === w.id ? (
                <NudgeDraft
                  messageId={w.lastId}
                  initial={n.draft ?? ""}
                  onEdit={() => setEdited(true)}
                  onSaved={() => setEdited(false)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}

/** The follow-up, written ahead of time: edit it, then save it to Gmail as a draft in the same thread. Never sends. */
function NudgeDraft({
  messageId,
  initial,
  onEdit,
  onSaved,
}: {
  messageId: string;
  initial: string;
  onEdit: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(initial);
  const [phase, setPhase] = useState<"ready" | "saving" | "saved">("ready");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const spots = findPlaceholders(text);
  const save = async () => {
    setPhase("saving");
    setError(null);
    try {
      const res = await fetch(`/api/replies/${messageId}/draft/save`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Couldn't save the draft.");
      setUrl(body.url);
      setPhase("saved");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setPhase("ready");
    }
  };
  return (
    <div className="rq__draft waitlist__draft">
      <textarea
        className="rq__text"
        value={text}
        rows={5}
        maxLength={8000}
        aria-label="Follow-up draft"
        placeholder="Write a short follow-up"
        ref={area}
        aria-invalid={spots.length ? true : undefined}
        disabled={phase !== "ready"}
        onChange={(e) => {
          setText(e.target.value);
          onEdit();
        }}
      />
      {phase === "saved" ? null : <DraftGaps spots={spots} textarea={area} />}
      <p className="rq__hint">AI draft. Read it before you send; nothing is sent from here.</p>
      <div className="rq__actions">
        {phase === "saved" && url ? (
          <a className="rq__btn rq__btn--primary" href={url} target="_blank" rel="noreferrer">
            Saved. Open in Gmail drafts
          </a>
        ) : (
          <button type="button" className="rq__btn rq__btn--primary" disabled={phase === "saving" || !text.trim() || spots.length > 0} onClick={save}>
            {phase === "saving" ? "Saving…" : "Save to Gmail drafts"}
          </button>
        )}
      </div>
      {error ? <p className="rq__error">{error}</p> : null}
    </div>
  );
}

/** When a chip stands for several conflicts or turnarounds: which one to look at. */
export function ChipItems({
  chip,
  anchorEl,
  theme,
  onPick,
  onClose,
}: {
  chip: AttentionChip;
  anchorEl: HTMLElement;
  theme: Theme;
  onPick: (item: AttentionItem) => void;
  onClose: () => void;
}) {
  const [anchor] = useState(() => anchorEl.getBoundingClientRect());
  return (
    <Popover anchor={anchor} theme={theme} onClose={onClose} ariaLabel={`${chip.count} ${chip.label}`} className="resolve">
      <p className="resolve__title">{chip.count} {chip.label}</p>
      <ul className="resolve__events">
        {chip.items.map((it) => (
          <li key={it.id}>
            <button type="button" className="resolve__event resolve__event--pick" onClick={() => onPick(it)}>
              <span className="resolve__pick">{it.title}</span>
              <span className="resolve__when">{it.detail}</span>
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/**
 * Resolving a conflict or a tight turnaround: say it's fine (the warning goes until either
 * event moves), open either event to move or delete it, or look at it on the calendar.
 */
export function ConflictCard({
  item,
  anchorEl,
  theme,
  use24,
  onClose,
}: {
  item: AttentionItem;
  anchorEl: HTMLElement;
  theme: Theme;
  use24: boolean;
  onClose: () => void;
}) {
  const { open } = useEventDetail();
  const [anchor] = useState(() => anchorEl.getBoundingClientRect());
  const events = item.events ?? [];
  return (
    <Popover anchor={anchor} theme={theme} onClose={onClose} ariaLabel={`Resolve: ${item.title}`} className="resolve">
      <p className="resolve__title">
        {item.kind === "conflict" ? "These overlap" : item.kind === "run" ? "Back to back, no break" : "Tight turnaround"}
      </p>
      <p className="resolve__detail">{item.detail}</p>
      {events.length === 2 ? <OverlapSnippet a={events[0]} b={events[1]} use24={use24} /> : null}
      <ul className="resolve__events">
        {events.map((e) => (
          <li key={e.id ?? e.name}>
            <button
              type="button"
              className="resolve__event"
              data-color={e.color}
              disabled={!e.id}
              title={e.id ? "Move, shorten or delete it" : undefined}
              onClick={() => {
                onClose();
                open(e, anchorEl);
              }}
            >
              <span className="resolve__name">{e.name}</span>
              <span className="resolve__when">
                {formatHour(e.start, use24)} – {formatHour(e.end, use24)}
              </span>
              {e.id ? <span className="resolve__edit">Edit</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <div className="resolve__actions">
        <button
          type="button"
          className="resolve__btn"
          onClick={() => {
            onClose();
            jump(item.target);
          }}
        >
          Show on calendar
        </button>
        <button
          type="button"
          className="resolve__btn resolve__btn--ok"
          onClick={() => {
            if (item.okKey) dismissConflict(item.okKey);
            onClose();
          }}
        >
          It&apos;s fine
        </button>
      </div>
    </Popover>
  );
}

/** The snippet's height stays about this tall however long the events run. */
const SNIPPET_PX = 104;

/**
 * The two events as the day calendar draws them: side by side on a small time scale, sized by
 * duration, with the stretch they share banded across both. Shows at a glance whether it's five
 * minutes or the whole meeting.
 */
function OverlapSnippet({ a, b, use24 }: { a: AgendaEvent; b: AgendaEvent; use24: boolean }) {
  // Half-hour padding around both, snapped to half hours so the ticks land on clock times.
  const from = Math.max(0, Math.floor(Math.min(a.start, b.start) * 2) / 2 - 0.5);
  const to = Math.min(24, Math.ceil(Math.max(a.end, b.end) * 2) / 2 + 0.5);
  const px = SNIPPET_PX / (to - from);
  const y = (h: number) => (h - from) * px;
  const ticks: number[] = [];
  // Every half hour on a short span, every hour or two on a long one.
  const step = to - from <= 3 ? 0.5 : to - from <= 7 ? 1 : 2;
  for (let h = Math.ceil(from / step) * step; h <= to; h += step) ticks.push(h);
  const shared = { start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) };
  return (
    <div className="resolve__snip" style={{ height: SNIPPET_PX }} aria-hidden="true">
      {ticks.map((h) => (
        <div key={h} className="resolve__tick" style={{ top: y(h) }}>
          <span>{formatHour(h, use24)}</span>
        </div>
      ))}
      {[a, b].map((e, i) => (
        <div
          key={e.id ?? e.name}
          className="resolve__block"
          data-color={e.color}
          style={{ top: y(e.start), height: Math.max(14, (e.end - e.start) * px - 1), left: i === 0 ? 3 : "calc(50% + 2px)", width: "calc(50% - 5px)" }}
        >
          {e.name}
        </div>
      ))}
      {shared.end > shared.start ? <div className="resolve__band" style={{ top: y(shared.start), height: (shared.end - shared.start) * px }} /> : null}
    </div>
  );
}
