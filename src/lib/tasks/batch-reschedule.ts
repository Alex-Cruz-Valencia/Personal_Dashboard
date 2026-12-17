/**
 * Moving many tasks to a day in one Todoist Sync request ("Reschedule all", the night review's
 * "move the rest"). Pure, so the route, the Todoist call and the undo agree, and so it can be
 * tested without Todoist. One `item_update` per task; each keeps its time of day and its repeat,
 * the same as a single move from the task menu.
 */

import { isoDateInZone, sameClockOnDay } from "@/lib/time";

/** Todoist's own limit on commands in one Sync request. */
export const MAX_BATCH = 100;

/** A Todoist due, as the API returns it. */
export interface DueLike {
  /** "YYYY-MM-DD" for all-day, or a timestamp for timed tasks. */
  date: string;
  /** Set only when the task has a fixed time; null = floating. */
  timezone: string | null;
  string: string;
  is_recurring: boolean;
}

export interface Move {
  id: string;
  /** "YYYY-MM-DD", or null to take the date off (only an undo does: the task had none). */
  date: string | null;
}

export interface Moved {
  id: string;
  /** The day it was on before (null when it had none), so undo can put it back. */
  from: string | null;
  to: string | null;
}

export interface BatchResult {
  moved: Moved[];
  /** Ids Todoist refused or couldn't find: they are where they were. */
  failed: string[];
}

export interface SyncCommand {
  type: "item_update";
  uuid: string;
  args: { id: string; due: Record<string, unknown> | null };
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isTimed(due: DueLike): boolean {
  return due.date.includes("T");
}

export function hasExplicitZone(value: string): boolean {
  return /[zZ]$|[+-]\d\d:?\d\d$/.test(value);
}

/** The local date a due falls on: a zoned timestamp is read in the viewer's zone, not as UTC. */
export function dueDayOf(due: DueLike, timezone: string): string {
  return isTimed(due) && hasExplicitZone(due.date) ? isoDateInZone(new Date(due.date), timezone) : due.date.slice(0, 10);
}

/** A due moved to `isoDate`, keeping its time of day and its repeat rule. */
export function movedDue(due: DueLike, isoDate: string, timezone: string): Record<string, unknown> {
  let date = isoDate;
  if (isTimed(due)) {
    date = hasExplicitZone(due.date) ? sameClockOnDay(due.date, isoDate, due.timezone ?? timezone) : isoDate + due.date.slice(10);
  }
  return due.is_recurring
    ? { date, string: due.string, is_recurring: true, timezone: due.timezone, lang: "en" }
    : { date, timezone: due.timezone };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The name Todoist's own app gives a one-off date ("Dec 17", "Dec 17 3:00 PM", "Jan 2 2027"):
 * Sync keeps whatever `string` it's sent, and a bare "2026-12-17" would read oddly in Todoist.
 */
export function dueName(date: string, todayIso: string): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  let name = `${MONTHS[m - 1]} ${d}`;
  if (date.slice(0, 4) !== todayIso.slice(0, 4)) name += ` ${y}`;
  if (date.length > 10) {
    const [h, min] = date.slice(11, 16).split(":").map(Number);
    const h12 = h % 12 || 12;
    name += ` ${h12}:${String(min).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  }
  return name;
}

/** The `due` one `item_update` sends to put a task on `isoDate`. */
export function batchDue(due: DueLike | null, isoDate: string, timezone: string, todayIso: string): Record<string, unknown> {
  if (!due) return { date: isoDate, string: dueName(isoDate, todayIso), lang: "en" };
  const moved = movedDue(due, isoDate, timezone);
  // A zoned time's name would need the viewer's clock; Todoist names those itself, as for a single move.
  if (due.is_recurring || (isTimed(due) && hasExplicitZone(due.date))) return moved;
  return { ...moved, string: dueName(moved.date as string, todayIso), lang: "en" };
}

/** The request body, checked: 1–100 moves, each a real-looking id (once) and a day. Else the problem. */
export function parseMoves(raw: unknown): Move[] | string {
  const list = raw && typeof raw === "object" ? (raw as { moves?: unknown }).moves : undefined;
  if (!Array.isArray(list) || list.length === 0) return "Send moves: [{ id, date }].";
  if (list.length > MAX_BATCH) return `At most ${MAX_BATCH} tasks at once.`;
  const seen = new Set<string>();
  const out: Move[] = [];
  for (const m of list) {
    const { id, date } = (m ?? {}) as { id?: unknown; date?: unknown };
    if (typeof id !== "string" || !ID.test(id)) return "Bad id.";
    if (date !== null && (typeof date !== "string" || !DAY.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))) return "Bad date.";
    if (seen.has(id)) return "Each task once.";
    seen.add(id);
    out.push({ id, date });
  }
  return out;
}

/** One command per task Todoist returned; ids it didn't return are `missing` (deleted, or not yours). */
export function planBatch(
  moves: Move[],
  tasks: { id: string; due: DueLike | null }[],
  timezone: string,
  todayIso: string,
  uuid: () => string,
): { commands: SyncCommand[]; byUuid: Map<string, Moved>; missing: string[] } {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const commands: SyncCommand[] = [];
  const byUuid = new Map<string, Moved>();
  const missing: string[] = [];
  for (const m of moves) {
    const task = byId.get(m.id);
    if (!task) {
      missing.push(m.id);
      continue;
    }
    const key = uuid();
    commands.push({ type: "item_update", uuid: key, args: { id: m.id, due: m.date === null ? null : batchDue(task.due, m.date, timezone, todayIso) } });
    byUuid.set(key, { id: m.id, from: task.due ? dueDayOf(task.due, timezone) : null, to: m.date });
  }
  return { commands, byUuid, missing };
}

/** Todoist's per-command answer mapped back to tasks: "ok" moved it, anything else (or nothing) didn't. */
export function readBatchStatus(status: Record<string, unknown> | undefined, byUuid: Map<string, Moved>): BatchResult {
  const moved: Moved[] = [];
  const failed: string[] = [];
  for (const [key, m] of byUuid) {
    if (status?.[key] === "ok") moved.push(m);
    else failed.push(m.id);
  }
  return { moved, failed };
}

/** The batch that takes a batch back: each task to the day it was on, or no date if it had none. */
export function undoMoves(moved: Moved[]): Move[] {
  return moved.flatMap((m) => (m.from !== m.to ? [{ id: m.id, date: m.from }] : []));
}
