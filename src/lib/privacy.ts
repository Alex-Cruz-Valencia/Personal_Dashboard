/**
 * Privacy mode: the page stays up and useful (shape of the day, counts, priorities, deadlines,
 * where messages came from) while every name, sender, subject, preview and AI summary is gone.
 *
 * Pure, so the page and tests share it. The server runs `redactDashboard` before rendering, so the
 * hidden text never reaches the browser at all (not the DOM, not the RSC payload): blur would only
 * hide it from people, not from a screenshot tool, view-source or a slow refresh.
 *
 * Rules:
 * - Keep what's structural: times, lengths, colors, kinds, counts, priorities, deadlines, due times,
 *   overdue days, channels, ages.
 * - Replace what's written by people: titles, places, guests, notes, senders, subjects, previews,
 *   project and section names, labels, AI summaries and drafts.
 * - Drop ids that carry names (calendar event ids hold the calendar's address) and links.
 */

import { CHANNELS, type Message } from "./messages";
import type { AgendaEvent, DashboardData, Reply, Task, Waiting, WeekDay } from "./types";
import type { Highlight, Highlights } from "./highlight";
import type { NutritionData } from "./nutrition";
import type { TrainingData } from "./health";
import { PREFS_COOKIE, readStoredSettings } from "./settings";

export const EVENT_LABEL = "Busy";
export const ALL_DAY_LABEL = "All-day event";
export const TASK_LABEL = "Task";
export const EMAIL_LABEL = "Email";
export const MESSAGE_LABEL = "Message";
export const SOMEONE = "Someone";

/** Same rule `sameMeeting` (attention.ts) uses, so copies of one meeting stay one meeting. */
const norm = (name: string) => name.trim().toLowerCase();

/**
 * A neutral name per event. Events at the exact same times get "Busy", "Busy 2", … by distinct
 * name, so a real double booking still reads as a conflict and one meeting on two calendars still
 * reads as one. Everything else is just "Busy".
 */
function eventLabels(events: AgendaEvent[]): Map<AgendaEvent, string> {
  const byTime = new Map<string, string[]>();
  const out = new Map<AgendaEvent, string>();
  for (const e of events) {
    if (e.allDay) {
      out.set(e, ALL_DAY_LABEL);
      continue;
    }
    const slot = `${e.start}-${e.end}`;
    const names = byTime.get(slot) ?? [];
    let i = names.indexOf(norm(e.name));
    if (i < 0) {
      names.push(norm(e.name));
      i = names.length - 1;
    }
    byTime.set(slot, names);
    out.set(e, i === 0 ? EVENT_LABEL : `${EVENT_LABEL} ${i + 1}`);
  }
  return out;
}

function redactEvent(e: AgendaEvent, name: string): AgendaEvent {
  return {
    name,
    where: "",
    start: e.start,
    end: e.end,
    kind: e.kind,
    ...(e.color ? { color: e.color } : {}),
    ...(e.allDay ? { allDay: true } : {}),
    ...(e.free ? { free: true } : {}),
    ...(e.response ? { response: e.response } : {}),
  };
}

export function redactEvents(events: AgendaEvent[]): AgendaEvent[] {
  const labels = eventLabels(events);
  return events.map((e) => redactEvent(e, labels.get(e) ?? EVENT_LABEL));
}

export function redactTask(t: Task): Task {
  return {
    ...(t.id ? { id: t.id } : {}),
    name: TASK_LABEL,
    priority: t.priority,
    meta: "",
    due: t.due,
    dueHour: t.dueHour,
    ...(t.overdueDays ? { overdueDays: t.overdueDays } : {}),
    ...(t.deadline ? { deadline: t.deadline } : {}),
    ...(t.durationMinutes ? { durationMinutes: t.durationMinutes } : {}),
    ...(t.isRecurring ? { isRecurring: true } : {}),
    ...(t.todoistPriority ? { todoistPriority: t.todoistPriority } : {}),
    ...(t.projectColor ? { projectColor: t.projectColor } : {}),
    ...(t.dueDate ? { dueDate: t.dueDate } : {}),
    ...(t.deferrals ? { deferrals: t.deferrals } : {}),
  };
}

export function redactReply(r: Reply): Reply {
  return {
    ...(r.id ? { id: r.id } : {}),
    ...(r.threadId ? { threadId: r.threadId } : {}),
    from: SOMEONE,
    subject: EMAIL_LABEL,
    age: r.age,
    note: "",
    ...(r.unread ? { unread: true } : {}),
    urgency: r.urgency,
  };
}

export function redactWaiting(w: Waiting): Waiting {
  return { id: w.id, to: SOMEONE, subject: EMAIL_LABEL, days: w.days, url: "", lastId: w.lastId };
}

/** The channel stays (that's "from where"); who, what and the AI's read of it go. */
export function redactMessage(m: Message): Message {
  return {
    key: m.key,
    channel: m.channel,
    sourceId: m.sourceId,
    ...(m.threadId ? { threadId: m.threadId } : {}),
    from: CHANNELS.find((c) => c.id === m.channel)?.label ?? MESSAGE_LABEL,
    where: MESSAGE_LABEL,
    text: "",
    age: m.age,
    urgency: m.urgency,
    ...(m.preview ? { preview: true } : {}),
  };
}

function redactWeek(days: WeekDay[]): WeekDay[] {
  return days.map((d) => ({
    ...d,
    events: d.events ? redactEvents(d.events) : null,
    tasks: d.tasks ? d.tasks.map((t) => ({ ...(t.id ? { id: t.id } : {}), name: TASK_LABEL, priority: t.priority, dueHour: t.dueHour })) : null,
  }));
}

/**
 * "It's fine" keys name their events (`kind|day|<id or name>@s-e|<id or name>@s-e`, see `pairKey`).
 * Rewrite each to what the redacted agenda will produce, so a conflict already waved off stays
 * waved off; a key that matches nothing today is dropped rather than passed through with a name in it.
 */
export function redactOkKeys(keys: string[], agenda: AgendaEvent[]): string[] {
  const labels = eventLabels(agenda);
  const out: string[] = [];
  for (const key of keys) {
    const parts = key.split("|");
    if (parts.length !== 4) continue;
    const mapped = parts.slice(2).map((p) => {
      const at = p.lastIndexOf("@");
      if (at < 0) return null;
      const head = p.slice(0, at);
      const span = p.slice(at + 1);
      const hit = agenda.find((e) => `${e.start}-${e.end}` === span && (e.id === head || (!e.id && e.name === head)));
      return hit ? `${labels.get(hit) ?? EVENT_LABEL}@${span}` : null;
    });
    if (mapped.every((m): m is string => m !== null)) out.push([parts[0], parts[1], ...mapped].join("|"));
  }
  return out;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The day note without names: what's left today, in counts. The AI note can name anything, so it never shows. */
export function privateDayNote(data: Pick<DashboardData, "agenda" | "tasks" | "today">): string {
  // One meeting on two calendars counts once.
  const ahead = new Set(
    data.agenda.filter((e) => !e.allDay && !e.free && e.end > data.today.nowHour).map((e) => `${e.start}-${e.end}|${norm(e.name)}`),
  ).size;
  const tasks = data.tasks.length;
  if (!ahead && !tasks) return "Nothing left on the calendar or the list today.";
  const parts = [
    ahead ? `${plural(ahead, "event", "events")} still ahead` : "no more events",
    tasks ? plural(tasks, "task", "tasks") : "no tasks",
  ];
  const line = `${parts[0]} and ${parts[1]} today.`;
  return line[0].toUpperCase() + line.slice(1);
}

/** The picks keep their task ids (to match rows) but not their names. */
function redactHighlights(h: Highlights | undefined): Highlights | undefined {
  if (!h) return h;
  const hide = (x: Highlight | null) => (x ? { taskId: x.taskId, name: TASK_LABEL } : null);
  return { today: hide(h.today), tomorrow: hide(h.tomorrow) };
}

/** The dashboard as privacy mode shows it. Weather, counts, sources and connection states stay. */
export function redactDashboard(data: DashboardData): DashboardData {
  return {
    ...data,
    dayNote: privateDayNote(data),
    tasks: data.tasks.map(redactTask),
    deadlineTasks: data.deadlineTasks ? data.deadlineTasks.map(redactTask) : data.deadlineTasks,
    // The count stays; what was done doesn't.
    doneToday: data.doneToday ? data.doneToday.map((d) => ({ id: d.id, name: TASK_LABEL, at: d.at })) : data.doneToday,
    agenda: redactEvents(data.agenda),
    allDay: redactEvents(data.allDay),
    replies: data.replies.map(redactReply),
    waiting: data.waiting.map(redactWaiting),
    messages: data.messages.map(redactMessage),
    okConflicts: redactOkKeys(data.okConflicts, data.agenda),
    highlights: redactHighlights(data.highlights),
    week: data.week ? redactWeek(data.week) : null,
    triage: {},
    nudges: {},
  };
}

/** What Health shows in privacy mode: counts only, no lifts, loads, meals, numbers or check-ins. */
export interface HealthPrivateSummary {
  /** Distinct days with a session in the last seven, today included. */
  trainingDays: number;
  /** Days since the last session; null with none on record. */
  lastSessionDaysAgo: number | null;
  /** Today's diary entries; null when nutrition isn't connected. */
  mealsToday: number | null;
  /** Training is sample data, not yours. */
  sample: boolean;
}

export function healthPrivateSummary(training: TrainingData, nutrition: NutritionData, today: string): HealthPrivateSummary {
  const recent = training.workouts.filter((w) => w.daysAgo >= 0 && w.daysAgo < 7);
  const days = new Set(recent.map((w) => w.date ?? String(w.daysAgo)));
  const last = training.workouts.reduce<number | null>((m, w) => (w.daysAgo >= 0 && (m === null || w.daysAgo < m) ? w.daysAgo : m), null);
  const day = nutrition.status === "connected" ? nutrition.days[today] : undefined;
  return {
    trainingDays: days.size,
    lastSessionDaysAgo: last,
    mealsToday: nutrition.status === "connected" ? (day?.meals.length ?? 0) : null,
    sample: training.source === "sample",
  };
}

/**
 * Whether a request comes from a page in privacy mode: the `dashboard_prefs` cookie says so, or the
 * page it came from (its Referer) carries `?privacy=on`. Routes that hand out details on demand
 * (an event's guests, a whole message, Clarify's items, AI summaries) refuse then, so a stray click
 * or an old tab can't pull them onto a shared screen.
 */
export function privacyRequested({ cookie, referer }: { cookie: string | null; referer: string | null }): boolean {
  if (referer) {
    try {
      const q = new URL(referer).searchParams.get("privacy");
      if (q === "on") return true;
      if (q === "off") return false;
    } catch {
      /* not a URL: fall through to the cookie */
    }
  }
  const raw = cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${PREFS_COOKIE}=`))
    ?.slice(PREFS_COOKIE.length + 1);
  if (!raw) return false;
  try {
    return readStoredSettings(decodeURIComponent(raw)).privacy === "on";
  } catch {
    return false;
  }
}
