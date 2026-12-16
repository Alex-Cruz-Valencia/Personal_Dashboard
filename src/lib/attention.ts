/**
 * "What did I miss?" — the attention strip's logic. Pure, so it runs the same
 * on server and client. Reads only data the dashboard already has.
 *
 * Times are decimal hours in the viewer's local day, like everywhere else.
 */

import { takesTime } from "./event-status";
import { minutesLabel } from "./plan";
import type { DeadlineRisk } from "./deadline-risk";
import type { AgendaEvent, Reply, Task, Waiting } from "./types";

/** Back-to-back events closer than this are flagged as a tight turnaround. */
export const TIGHT_GAP_MINUTES = 10;
/** Events this long are treated as all-day banners, not conflicts. */
const ALL_DAY_HOURS = 12;

export type AttentionKind = "conflict" | "tight" | "run" | "overdue" | "risk" | "reply" | "waiting";

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  /** Short label for the kind chip. */
  label: string;
  title: string;
  detail: string;
  /** How many things it stands for, when one item rolls up several. */
  count?: number;
  /** Where clicking it scrolls to. */
  target: "arc" | "tasks" | "replies";
  /** For reply items: the messages it counts, so the strip can open them. */
  replyIds?: string[];
  /** For "waiting on others": the sent threads it counts. */
  waitingIds?: string[];
  /** For conflicts and tight turnarounds: the two events, so the strip can offer to edit them. */
  events?: AgendaEvent[];
  /**
   * For conflicts and tight turnarounds: the pair and their exact times, so "It's fine" holds
   * only until either event moves.
   */
  okKey?: string;
  /** For back-to-back runs: when it starts and ends, so the chip can say "1–4pm". */
  span?: { start: number; end: number };
  /** For deadlines at risk: the tasks it counts. */
  taskIds?: string[];
}

const pairKey = (todayIso: string, a: AgendaEvent, b: AgendaEvent) =>
  [todayIso, ...[a, b].map((e) => `${e.id ?? e.name}@${e.start}-${e.end}`)].join("|");

/** One meeting on two calendars comes back as two events; it doesn't conflict with itself. */
const sameMeeting = (a: AgendaEvent, b: AgendaEvent) =>
  a.start === b.start && a.end === b.end && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** "18h" → 0.75, "3d" → 3, anything unparseable → 0. */
function ageDays(age: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*([a-z]+)/i.exec(age.trim());
  if (!m) return 0;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith("m") && unit !== "mo") return n / 1440;
  if (unit.startsWith("h")) return n / 24;
  if (unit.startsWith("d")) return n;
  if (unit.startsWith("w")) return n * 7;
  return n * 30;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildAttention(input: {
  agenda: AgendaEvent[];
  tasks: Task[];
  replies: Reply[];
  /** Sent emails nobody has answered yet. */
  waiting?: Waiting[];
  nowHour: number;
  /** Ties a dismissed conflict to today, so "It's fine" doesn't carry over to a repeat tomorrow. */
  todayIso?: string;
  /** Deadlines at risk (`deadlineRisk`), rolled up after overdue. */
  atRisk?: DeadlineRisk[];
}): AttentionItem[] {
  const { agenda, tasks, replies, waiting = [], nowHour, todayIso = "", atRisk = [] } = input;
  const items: AttentionItem[] = [];

  // Only what's still ahead (or underway) matters for conflicts and gaps. Free events and
  // invitations not answered yet hold no time, so they can't conflict or crowd a turnaround.
  const upcoming = agenda
    .filter((e) => e.end > nowHour && e.end - e.start < ALL_DAY_HOURS && takesTime(e))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  // Conflicts: each event against every later one that starts before it ends.
  const seen = new Set<string>();
  for (let i = 0; i < upcoming.length; i++) {
    for (let j = i + 1; j < upcoming.length; j++) {
      const a = upcoming[i];
      const b = upcoming[j];
      if (b.start >= a.end) break;
      if (sameMeeting(a, b)) continue;
      const key = `${a.name}|${b.name}|${a.start}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const overlap = Math.round((Math.min(a.end, b.end) - b.start) * 60);
      items.push({
        id: `conflict-${i}-${j}`,
        kind: "conflict",
        label: "Conflict",
        title: `${a.name} overlaps ${b.name}`,
        detail: `${minutesLabel(Math.max(1, overlap))} of overlap`,
        target: "arc",
        events: [a, b],
        okKey: `conflict|${pairKey(todayIso, a, b)}`,
      });
    }
  }

  // Back-to-back runs: one line for the stretch, instead of a "tight" chip for every pair in it.
  const runs = meetingRuns(agenda, nowHour);
  const inRun = new Set<AgendaEvent>(runs.flatMap((r) => r.events));
  runs.forEach((r, i) => {
    items.push({
      id: `run-${i}`,
      kind: "run",
      label: "Back-to-back",
      title: `${r.events.length} meetings back to back`,
      detail: r.events.map((e) => e.name).join(", "),
      count: r.events.length,
      target: "arc",
      events: r.events,
      span: { start: r.start, end: r.end },
      okKey: `run|${[todayIso, ...r.events.map((e) => `${e.id ?? e.name}@${e.start}-${e.end}`)].join("|")}`,
    });
  });

  // Tight gaps: consecutive, non-overlapping events with almost no breathing room.
  for (let i = 0; i < upcoming.length - 1; i++) {
    const a = upcoming[i];
    const b = upcoming[i + 1];
    const gap = Math.round((b.start - a.end) * 60);
    if (gap < 0 || gap >= TIGHT_GAP_MINUTES || b.start <= nowHour) continue;
    if (inRun.has(a) && inRun.has(b)) continue;
    items.push({
      id: `tight-${i}`,
      kind: "tight",
      label: "Tight",
      title: `${a.name} then ${b.name}`,
      detail: gap === 0 ? "Back to back" : `${plural(gap, "min")} between`,
      target: "arc",
      events: [a, b],
      okKey: `tight|${pairKey(todayIso, a, b)}`,
    });
  }

  // Overdue tasks, rolled into one line so a long backlog doesn't flood the strip.
  const overdue = tasks
    .filter((t) => (t.overdueDays ?? 0) > 0)
    .sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0));
  if (overdue.length) {
    const oldest = overdue[0];
    items.push({
      id: "overdue",
      kind: "overdue",
      label: "Overdue",
      title: plural(overdue.length, "task") + " past due",
      detail: `Oldest: ${oldest.name} (${plural(oldest.overdueDays ?? 0, "day")})`,
      count: overdue.length,
      target: "tasks",
    });
  }

  // Deadlines at risk: next to overdue, since both are "this task needs a decision".
  if (atRisk.length) {
    const first = atRisk[0];
    items.push({
      id: "risk",
      kind: "risk",
      label: "At risk",
      title: `${plural(atRisk.length, "deadline")} at risk`,
      detail: `${first.task.name}: ${first.reason}`,
      count: atRisk.length,
      target: "tasks",
      taskIds: atRisk.flatMap((r) => (r.task.id ? [r.task.id] : [])),
    });
  }

  // Replies: anyone blocked first, then the rest by how long they've waited.
  const ids = (rs: Reply[]) => rs.flatMap((r) => (r.id ? [r.id] : []));
  const blocking = replies.filter((r) => r.urgency === 1);
  const rest = replies.filter((r) => r.urgency !== 1);
  const oldestOf = (rs: Reply[]) =>
    rs.reduce((m, r) => (ageDays(r.age) > ageDays(m.age) ? r : m), rs[0]);
  if (blocking.length) {
    const o = oldestOf(blocking);
    items.push({
      id: "reply-blocking",
      kind: "reply",
      label: "Blocking",
      title: `${plural(blocking.length, "reply", "replies")} holding someone up`,
      detail: `${o.from}, ${o.age}`,
      count: blocking.length,
      target: "replies",
      replyIds: ids(blocking),
    });
  }
  if (rest.length) {
    const o = oldestOf(rest);
    items.push({
      id: "reply-waiting",
      kind: "reply",
      label: "Waiting",
      title: `${rest.length} ${rest.length === 1 ? "reply" : "replies"} waiting`,
      detail: `Longest: ${o.from}, ${o.age}`,
      count: rest.length,
      target: "replies",
      replyIds: ids(rest),
    });
  }

  // Waiting on others: last, since it's someone else's move.
  if (waiting.length) {
    const o = waiting.reduce((m, w) => (w.days > m.days ? w : m), waiting[0]);
    items.push({
      id: "waiting",
      kind: "waiting",
      label: "Waiting on",
      title: `${plural(waiting.length, "email")} with no answer yet`,
      detail: `Longest: ${o.to}, ${plural(o.days, "day")}`,
      count: waiting.length,
      target: "replies",
      waitingIds: waiting.map((w) => w.id),
    });
  }

  return items;
}

/** One chip in the strip: a count, what it counts, and the items behind it. */
export interface AttentionChip {
  id: string;
  kind: AttentionKind;
  count: number;
  label: string;
  items: AttentionItem[];
}

function chipLabel(id: string, n: number): string {
  if (id === "conflict") return n === 1 ? "conflict" : "conflicts";
  if (id === "tight") return n === 1 ? "tight turnaround" : "tight turnarounds";
  if (id.startsWith("run")) return "back-to-back";
  if (id === "overdue") return "overdue";
  if (id === "risk") return "at risk";
  if (id === "reply-blocking") return "blocking someone";
  if (id === "waiting") return "waiting on others";
  return n === 1 ? "reply waiting" : "replies waiting";
}

/** Rolls the items into one chip per kind, so the strip stays a single line. */
export function attentionChips(items: AttentionItem[]): AttentionChip[] {
  const chips = new Map<string, AttentionChip>();
  for (const it of items) {
    // Replies split by urgency, and each run is its own chip: two runs aren't "7 back-to-back".
    const id = it.kind === "reply" || it.kind === "run" ? it.id : it.kind;
    const chip = chips.get(id) ?? { id, kind: it.kind, count: 0, label: "", items: [] };
    chip.count += it.count ?? 1;
    chip.items.push(it);
    chips.set(id, chip);
  }
  return [...chips.values()].map((c) => ({ ...c, label: chipLabel(c.id, c.count) }));
}

/**
 * Real, timed events that take up time: not all-day banners, not ones marked free, not
 * invitations still waiting for an answer.
 */
function timed(agenda: AgendaEvent[]): AgendaEvent[] {
  return agenda.filter((e) => e.end - e.start < ALL_DAY_HOURS && takesTime(e));
}

/** Open stretches in [from, to] at least `minMinutes` long, for the arc's "free" labels. */
export function freeSpans(
  agenda: AgendaEvent[],
  from: number,
  to: number,
  minMinutes = 20,
): { start: number; end: number; minutes: number }[] {
  const spans = timed(agenda)
    .map((e) => [Math.max(e.start, from), Math.min(e.end, to)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  const out: { start: number; end: number; minutes: number }[] = [];
  let cursor = from;
  const push = (s: number, e: number) => {
    const minutes = Math.round((e - s) * 60);
    if (minutes >= minMinutes) out.push({ start: s, end: e, minutes });
  };
  for (const [s, e] of spans) {
    if (s > cursor) push(cursor, s);
    cursor = Math.max(cursor, e);
  }
  if (to > cursor) push(cursor, to);
  return out;
}

/** The stretches where two events overlap, for the arc's conflict marks. */
export function conflictSpans(agenda: AgendaEvent[]): { start: number; end: number; names: string }[] {
  const ev = timed(agenda).sort((a, b) => a.start - b.start || a.end - b.end);
  const out: { start: number; end: number; names: string }[] = [];
  for (let i = 0; i < ev.length; i++) {
    for (let j = i + 1; j < ev.length; j++) {
      if (ev[j].start >= ev[i].end) break;
      if (sameMeeting(ev[i], ev[j])) continue;
      out.push({
        start: ev[j].start,
        end: Math.min(ev[i].end, ev[j].end),
        names: `${ev[i].name} and ${ev[j].name}`,
      });
    }
  }
  return out;
}

/** What's under way or coming up, with the event itself (for its time, color and detail card). */
export interface UpNext {
  mode: "now" | "next";
  name: string;
  /** Minutes left (now) or until it starts (next), at least 1. */
  minutes: number;
  event: AgendaEvent;
}

/** "Now: X, 20 min left" or "Next: Y in 1h 5m"; null when the day is clear. */
export function upNext(agenda: AgendaEvent[], nowHour: number): UpNext | null {
  // An unanswered invitation still gets the readout (and its Join): you may well go. Free ones don't.
  const ev = agenda.filter((e) => e.end - e.start < ALL_DAY_HOURS && !e.free);
  const current = ev
    .filter((e) => e.start <= nowHour && e.end > nowHour)
    .sort((a, b) => a.end - b.end)[0];
  if (current) return { mode: "now", name: current.name, minutes: Math.max(1, Math.round((current.end - nowHour) * 60)), event: current };
  const next = ev.filter((e) => e.start > nowHour).sort((a, b) => a.start - b.start)[0];
  if (next) return { mode: "next", name: next.name, minutes: Math.max(1, Math.round((next.start - nowHour) * 60)), event: next };
  return null;
}

/**
 * One event on one day, for hiding the calendar's readout (×) for just that event: the next event
 * gets a readout again, and the same event doesn't come back when it turns from "Next" to "Now".
 * Work and school events have no id, so their name and start stand in.
 */
export function upNextKey(iso: string, e: Pick<AgendaEvent, "id" | "name" | "start">): string {
  return `${iso}|${e.id ?? e.name}|${e.start}`;
}

/**
 * The time half of the calendar's readout: a clock time first, then the countdown, since "2:45pm"
 * is what you plan around and "in 1h 44m" is how soon. "2:45pm · in 1h 44m" / "until 3:45pm · 40 min left".
 * `clock` and `span` format an hour and a duration in minutes the way the page does.
 */
export function upNextWhen(next: UpNext, clock: (h: number) => string, span: (minutes: number) => string): string {
  return next.mode === "now"
    ? `until ${clock(next.event.end)} · ${span(next.minutes)} left`
    : `${clock(next.event.start)} · in ${span(next.minutes)}`;
}

/* ---------- back-to-back runs ---------- */

/** This many meetings in a row, each with less than TIGHT_GAP_MINUTES before the next, make a run. */
export const RUN_MIN_MEETINGS = 3;

/** A stretch of meetings with no real break between them. */
export interface MeetingRun {
  start: number;
  end: number;
  /** The meetings in it, in order (one meeting on two calendars counts once). */
  events: AgendaEvent[];
}

/**
 * Back-to-back runs: RUN_MIN_MEETINGS or more timed meetings (not all-day, not "free") where each
 * starts less than TIGHT_GAP_MINUTES after the run so far has ended. Overlaps chain too: a conflict
 * inside a run is still no break. Only runs that haven't ended by `nowHour` count. Nothing here
 * books or moves anything; it's for a quiet mark.
 */
export function meetingRuns(agenda: AgendaEvent[], nowHour = 0): MeetingRun[] {
  const ev = timed(agenda).sort((a, b) => a.start - b.start || a.end - b.end);
  const runs: MeetingRun[] = [];
  let cur: MeetingRun | null = null;
  const close = () => {
    if (cur && cur.events.length >= RUN_MIN_MEETINGS && cur.end > nowHour) runs.push(cur);
  };
  for (const e of ev) {
    // Gaps compare in whole minutes, like the tight-turnaround check, so 9.99999 isn't a gap.
    if (cur && Math.round((e.start - cur.end) * 60) < TIGHT_GAP_MINUTES) {
      if (!cur.events.some((x) => sameMeeting(x, e))) cur.events.push(e);
      cur.end = Math.max(cur.end, e.end);
      continue;
    }
    close();
    cur = { start: e.start, end: e.end, events: [e] };
  }
  close();
  return runs;
}

/** "1–4pm", "11:30am–1pm", or "13:00–16:00" in 24-hour time. For short, one-line labels. */
export function compactSpan(start: number, end: number, use24 = false): string {
  const hm = (h: number) => {
    const x = ((h % 24) + 24) % 24;
    let hh = Math.floor(x);
    let mm = Math.round((x - hh) * 60);
    if (mm === 60) {
      hh = (hh + 1) % 24;
      mm = 0;
    }
    return { hh, mm };
  };
  const pad = (n: number) => String(n).padStart(2, "0");
  if (use24) {
    const f = (h: number) => {
      const { hh, mm } = hm(h);
      return `${pad(hh)}:${pad(mm)}`;
    };
    return `${f(start)}–${f(end)}`;
  }
  const f = (h: number) => {
    const { hh, mm } = hm(h);
    const twelve = hh % 12 === 0 ? 12 : hh % 12;
    return { text: mm ? `${twelve}:${pad(mm)}` : `${twelve}`, mer: hh < 12 ? "am" : "pm" };
  };
  const a = f(start);
  const b = f(end);
  return `${a.text}${a.mer === b.mer ? "" : a.mer}–${b.text}${b.mer}`;
}
