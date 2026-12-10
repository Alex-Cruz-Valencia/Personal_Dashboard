import type { ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem, Project, Section } from "@/lib/types";

/**
 * Clarify's list: how each row reads, and which suggestions are complete enough to apply in a
 * batch without opening them. Pure, so it is tested directly; the writes live in `Clarify.tsx`.
 */

/** The projects that some outcomes move a task into, found by name. */
export interface Homes {
  waitingId?: string;
  somedayId?: string;
}

export function findHomes(projects: Project[]): Homes {
  const by = (name: string) => projects.find((p) => !p.inbox && p.name.trim().toLowerCase() === name)?.id;
  return { waitingId: by("waiting on"), somedayId: by("someday") };
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "15:00" → "3pm", "09:30" → "9:30am". */
export function shortTime(t: string): string {
  const m = TIME.exec(t);
  if (!m) return t;
  const h = Number(m[1]);
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 || 12;
  return m[2] === "00" ? `${h12}${suffix}` : `${h12}:${m[2]}${suffix}`;
}

/** "2026-12-10" → "Thu Dec 10" ("Today"/"Tomorrow" when it is). */
export function shortDate(iso: string, todayIso: string): string {
  if (iso === todayIso) return "Today";
  const d = new Date(`${iso}T12:00:00Z`);
  const t = new Date(`${todayIso}T12:00:00Z`);
  if (Math.round((d.getTime() - t.getTime()) / 86_400_000) === 1) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "+1 task", "+1 event", "+2 more" for the row. */
export function extrasNote(s: ClarifySuggestion): string {
  if (!s.also.length) return "";
  if (s.also.length === 1) return `+1 ${s.also[0].outcome}`;
  return `+${s.also.length} more`;
}

/** The suggestion in a few words for the row: "Task · Evergreen / Ops · Fri · 30m", "Event · Thu Dec 10 3pm · Lab". */
export function suggestionLine(
  s: ClarifySuggestion,
  projects: Project[],
  todayIso: string,
  more: { sections?: Section[]; calendars?: { id: string; label: string }[] } = {},
): string {
  const project = s.projectId ? projects.find((p) => p.id === s.projectId)?.name : undefined;
  const section = s.sectionId ? more.sections?.find((x) => x.id === s.sectionId)?.name : undefined;
  const when = s.date ? `${shortDate(s.date, todayIso)}${s.start ? ` ${shortTime(s.start)}` : ""}` : "";
  switch (s.outcome) {
    case "task":
      return ["Task", project && section ? `${project} / ${section}` : project, when, s.duration ? `${s.duration}m` : "", ...s.taskLabels.map((l) => `@${l}`)]
        .filter(Boolean)
        .join(" · ");
    case "event": {
      const cal = s.calendarId ? more.calendars?.find((c) => c.id === s.calendarId)?.label : undefined;
      return ["Event", when, cal, s.clash ? "clashes" : ""].filter(Boolean).join(" · ");
    }
    case "reply":
      return "Reply";
    case "waiting":
      return s.waiting ? ["Waiting on " + s.waiting.who, s.waiting.followUp ? `check ${shortDate(s.waiting.followUp, todayIso)}` : ""].filter(Boolean).join(" · ") : "Waiting on someone";
    case "someday":
      return "Someday";
    case "file":
      return s.notion ? ["Keep in Notion", s.notion.type, s.notion.projectName].filter(Boolean).join(" · ") : `File to ${s.label ?? "a label"}`;
    case "done":
      return "Already done";
    case "trash":
      return "Let it go";
  }
}

/**
 * Whether this suggestion can be applied as it stands, from a checkbox, without opening the item.
 * It must leave the item a real home and need nothing more from you: no open question, a project
 * for a task, a full time for an event, the right project to move to. Replies need writing and
 * deleting can't always be undone, so neither is ever applied in a batch.
 */
export function batchReady(item: ClarifyItem, s: ClarifySuggestion | null | undefined, homes: Homes): boolean {
  if (!s || s.ask || s.id !== item.id) return false;
  // Every extra has to be ready too: a task with a home, an event with nothing booked then.
  if (!s.also.every((x) => (x.outcome === "task" ? Boolean(x.projectId) : !x.clash))) return false;
  switch (s.outcome) {
    case "task":
      return Boolean(s.projectId && s.title.trim());
    case "event":
      // Something already booked then needs a look before it's added.
      return Boolean(s.title.trim() && s.date && s.start && s.end && s.end > s.start && !s.clash);
    case "waiting":
      return item.kind === "task" && Boolean(homes.waitingId);
    case "someday":
      return item.kind === "task" && Boolean(homes.somedayId);
    case "file":
      return item.kind === "note" ? Boolean(s.notion?.type) : item.kind === "email" && Boolean(s.label);
    case "done":
      return true;
    default:
      return false;
  }
}

/** Where to go after a row is gone or skipped: the next row, else the one before, else nothing. */
export function nextAfter(ids: string[], gone: string): string | null {
  const i = ids.indexOf(gone);
  if (i < 0) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/** A booked stretch of a day, in decimal hours, as the conflict check reads it. */
export interface BusySlot {
  name: string;
  start: number;
  end: number;
}

const hours = (t: string) => {
  const m = TIME.exec(t);
  return m ? Number(m[1]) + Number(m[2]) / 60 : NaN;
};
const clock = (h: number) => shortTime(`${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`);

/**
 * What a new event from `start` to `end` would overlap, in a few words ("Standup 3–3:30pm"), or
 * null. Touching ends don't count. A warning only: you may still add it.
 */
export function clashWith(slots: BusySlot[], start: string, end: string): string | null {
  const a = hours(start);
  const b = hours(end);
  if (!(b > a)) return null;
  const hits = slots.filter((x) => x.start < b && x.end > a).sort((x, y) => x.start - y.start);
  if (!hits.length) return null;
  const first = `${hits[0].name} ${clock(hits[0].start).replace(/(am|pm)$/, (m) => (clock(hits[0].end).endsWith(m) ? "" : m))}–${clock(hits[0].end)}`;
  return hits.length > 1 ? `${first} and ${hits.length - 1} more` : first;
}

/** The task fields Clarify writes, as the PATCH /api/tasks/[id] body takes them. */
export interface TaskPatch {
  content?: string;
  projectId?: string;
  sectionId?: string;
  todoistPriority?: 1 | 2 | 3 | 4;
  due?: string | null;
  deadline?: string | null;
  labels?: string[];
  durationMinutes?: number | null;
  description?: string;
}

/** What a task turns into, from the chosen fields: the write, and the write that undoes it exactly. */
export function planTaskEdit(
  item: Pick<ClarifyItem, "title" | "detail" | "dueDate" | "priority" | "labels" | "durationMinutes" | "deadline">,
  chosen: {
    title: string;
    projectId: string;
    sectionId?: string | null;
    priority: 1 | 2 | 3 | 4;
    due?: string | null;
    deadline?: string | null;
    labels?: string[];
    duration?: number | null;
    /** Notes to write, when they change (a link moved out of the rough title). */
    notes?: string | null;
  },
  inboxId: string,
): { patch: TaskPatch; undo: TaskPatch } {
  const before = item.labels ?? [];
  const labels = [...before, ...(chosen.labels ?? []).filter((l) => !before.includes(l))];
  const dueChanged = chosen.due !== undefined && (chosen.due ?? "") !== (item.dueDate ?? "");
  const deadlineChanged = Boolean(chosen.deadline) && chosen.deadline !== item.deadline;
  const durationChanged = Boolean(chosen.duration) && chosen.duration !== item.durationMinutes;
  const patch: TaskPatch = {
    content: chosen.title.trim(),
    ...(chosen.sectionId ? { sectionId: chosen.sectionId } : { projectId: chosen.projectId }),
    todoistPriority: chosen.priority,
    ...(dueChanged ? { due: chosen.due || null } : {}),
    ...(deadlineChanged ? { deadline: chosen.deadline } : {}),
    ...(labels.length !== before.length ? { labels } : {}),
    ...(durationChanged ? { durationMinutes: chosen.duration } : {}),
    ...(chosen.notes != null ? { description: chosen.notes } : {}),
  };
  const undo: TaskPatch = {
    content: item.title,
    ...(inboxId ? { projectId: inboxId } : {}),
    todoistPriority: item.priority ?? 4,
    ...(dueChanged ? { due: item.dueDate ?? null } : {}),
    ...(deadlineChanged ? { deadline: item.deadline ?? null } : {}),
    ...(patch.labels ? { labels: before } : {}),
    ...(durationChanged ? { durationMinutes: item.durationMinutes ?? null } : {}),
    ...(chosen.notes != null ? { description: item.detail ?? "" } : {}),
  };
  return { patch, undo };
}

/**
 * Moving a task to "Waiting on": who it's on goes at the top of its notes (with today's date, so you
 * can see how long it's been), and the follow-up date becomes its date so it comes back to you.
 */
export function planWaiting(
  item: Pick<ClarifyItem, "detail" | "dueDate"> & { title?: string },
  waitingId: string,
  waiting: { who: string; followUp: string | null } | null,
  todayIso: string,
  inboxId: string,
  /** The task's new name, e.g. "I'm waiting on Joyce to grant me access"; kept as is when empty or unchanged. */
  title?: string,
): { patch: TaskPatch; undo: TaskPatch } {
  const who = waiting?.who.trim();
  const notes = item.detail ?? "";
  const line = who ? `Waiting on ${who} since ${todayIso}` : "";
  const followUp = waiting?.followUp && waiting.followUp !== item.dueDate ? waiting.followUp : null;
  const rename = title?.trim() && item.title !== undefined && title.trim() !== item.title ? title.trim() : null;
  return {
    patch: {
      projectId: waitingId,
      ...(rename ? { content: rename } : {}),
      ...(line ? { description: notes ? `${line}\n${notes}` : line } : {}),
      ...(followUp ? { due: followUp } : {}),
    },
    undo: {
      ...(inboxId ? { projectId: inboxId } : {}),
      ...(rename ? { content: item.title } : {}),
      ...(line ? { description: notes } : {}),
      ...(followUp ? { due: item.dueDate ?? null } : {}),
    },
  };
}

