import type { ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem, Project } from "@/lib/types";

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

/** The suggestion in a few words for the row: "Task · Evergreen · Fri", "Event · Thu Dec 10 3pm". */
export function suggestionLine(s: ClarifySuggestion, projects: Project[], todayIso: string): string {
  const project = s.projectId ? projects.find((p) => p.id === s.projectId)?.name : undefined;
  const when = s.date ? `${shortDate(s.date, todayIso)}${s.start ? ` ${shortTime(s.start)}` : ""}` : "";
  switch (s.outcome) {
    case "task":
      return ["Task", project, when].filter(Boolean).join(" · ");
    case "event":
      return ["Event", when].filter(Boolean).join(" · ");
    case "reply":
      return "Reply";
    case "waiting":
      return "Waiting on someone";
    case "someday":
      return "Someday";
    case "file":
      return `File to ${s.label ?? "a label"}`;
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
  switch (s.outcome) {
    case "task":
      return Boolean(s.projectId && s.title.trim());
    case "event":
      return Boolean(s.title.trim() && s.date && s.start && s.end && s.end > s.start);
    case "waiting":
      return item.kind === "task" && Boolean(homes.waitingId);
    case "someday":
      return item.kind === "task" && Boolean(homes.somedayId);
    case "file":
      return item.kind === "email" && Boolean(s.label);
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
