/**
 * The day's Highlight: one task picked as "the one thing" for a date, at the end of the Day review
 * or from the task menu. Pure, so the route, the store, the page and the MCP agree on its shape.
 * Only the task's id and name are kept (the name so the pin still reads once the task leaves
 * today's list); nothing is written to Todoist or the calendar.
 */

import { rankTasks } from "./mcp/focus";
import type { Priority, Task, WeekTask } from "./types";

export interface Highlight {
  taskId: string;
  name: string;
}

/** Today's and tomorrow's picks, read together on each render. */
export interface Highlights {
  today: Highlight | null;
  tomorrow: Highlight | null;
}

export const NO_HIGHLIGHTS: Highlights = { today: null, tomorrow: null };

/** Long enough for any task name; a runaway client can't grow the store. */
export const MAX_HIGHLIGHT_NAME = 300;
/** How many tasks the pick offers. */
export const MAX_CHOICES = 5;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const validHighlightDate = (d: unknown): d is string => typeof d === "string" && DATE_RE.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

/** A stored or posted highlight, cleaned; null for anything malformed. */
export function cleanHighlight(raw: unknown): Highlight | null {
  if (!raw || typeof raw !== "object") return null;
  const { taskId, name } = raw as { taskId?: unknown; name?: unknown };
  if (typeof taskId !== "string" || !ID_RE.test(taskId) || typeof name !== "string") return null;
  // Control characters out, whitespace folded: it's shown on one line.
  const tidy = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_HIGHLIGHT_NAME);
  return tidy ? { taskId, name: tidy } : null;
}

export type HighlightRequest = { date: string; highlight: Highlight | null };

/** The route's body: `{ date, taskId, name }` sets, `{ date, clear: true }` clears. */
export function parseHighlightRequest(body: unknown): HighlightRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { date?: unknown; clear?: unknown };
  if (!validHighlightDate(b.date)) return null;
  if (b.clear === true) return { date: b.date, highlight: null };
  const highlight = cleanHighlight(body);
  return highlight ? { date: b.date, highlight } : null;
}

/** The day after an ISO date. */
export function nextDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** How the pin shows a pick: the live task when it's still on today's list, else the stored name. */
export function resolveHighlight(h: Highlight | null, tasks: Task[]): { highlight: Highlight; task: Task | null } | null {
  if (!h) return null;
  const task = tasks.find((t) => t.id === h.taskId) ?? null;
  return { highlight: task ? { taskId: h.taskId, name: task.name } : h, task };
}

export interface Choice {
  id: string;
  name: string;
}

const PRIORITY_ORDER: Record<Priority, number> = { 1: 0, 2: 1, 3: 2 };

/**
 * What the Day review offers as the one thing. Morning: today's open tasks, ranked like `get_focus`.
 * Night: what was just moved to tomorrow (ranked), then tomorrow's own tasks by priority. Each once.
 */
export function highlightChoices(
  mode: "morning" | "night",
  { today, movedToTomorrow, tomorrow }: { today: Task[]; movedToTomorrow: Task[]; tomorrow: WeekTask[] | null },
  todayIso: string,
  nowHour: number,
): Choice[] {
  const ranked = (list: Task[]) => rankTasks(list.filter((t) => t.id), todayIso, nowHour).map((r) => ({ id: r.id as string, name: r.name }));
  const pool: Choice[] =
    mode === "morning"
      ? ranked(today)
      : [
          ...ranked(movedToTomorrow),
          ...[...(tomorrow ?? [])]
            .filter((t): t is WeekTask & { id: string } => Boolean(t.id))
            .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
            .map((t) => ({ id: t.id, name: t.name })),
        ];
  const seen = new Set<string>();
  return pool.filter((c) => !seen.has(c.id) && Boolean(seen.add(c.id))).slice(0, MAX_CHOICES);
}
