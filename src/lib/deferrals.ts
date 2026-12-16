/**
 * How often the dashboard has pushed a task to a later day. Pure, so the store, the route and
 * the task card agree. Only task ids, counts and the day of the last move are kept: never names.
 *
 * Todoist itself has no "postponed" count, and its activity log depends on the plan, so the
 * dashboard counts its own moves (task menu, Day review, Clarify, MCP) as they happen.
 */

import { revertPatch } from "./task-undo";
import type { Project, Task } from "./types";

/** From this many moves a task reads as stuck, and the choices turn to a real decision. */
export const STUCK_AT = 3;
/** A count no move has touched for this long is forgotten. */
export const KEEP_DAYS = 60;
/** Plenty for one person's tasks; a runaway client can't grow the store without bound. */
export const MAX_TRACKED = 500;

export interface Deferral {
  /** Moves to a later day, less moves back to an earlier one (an undo, or pulling it forward). */
  n: number;
  /** The day of the last change, "YYYY-MM-DD". */
  at: string;
}

export type Deferrals = Record<string, Deferral>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const day = (v: string | null | undefined): string | null => (v && DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);

/**
 * +1 when a task goes to a later day, -1 when it comes back to an earlier one, 0 otherwise.
 * Giving an undated task a date, or clearing a date, isn't a postponement.
 */
export function moveStep(from: string | null | undefined, to: string | null | undefined): -1 | 0 | 1 {
  const a = day(from);
  const b = day(to);
  if (!a || !b || a === b) return 0;
  return b > a ? 1 : -1;
}

/** The entry after one move; null when there's nothing left to remember. */
export function recordMove(prev: Deferral | undefined, from: string | null | undefined, to: string | null | undefined, todayIso: string): Deferral | null {
  const step = moveStep(from, to);
  if (!step) return prev ?? null;
  const n = Math.max(0, (prev?.n ?? 0) + step);
  return n ? { n, at: todayIso } : null;
}

const ageDays = (at: string, todayIso: string) => (Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${at}T00:00:00Z`)) / 86_400_000;

/** Well-formed, recent entries only, the most recently moved kept when there are too many. */
export function pruneDeferrals(map: Deferrals, todayIso: string): Deferrals {
  const kept = Object.entries(map)
    .filter(([id, d]) => ID.test(id) && d.n > 0 && ageDays(d.at, todayIso) <= KEEP_DAYS)
    .sort((a, b) => (a[1].at < b[1].at ? 1 : a[1].at > b[1].at ? -1 : 0))
    .slice(0, MAX_TRACKED);
  return Object.fromEntries(kept);
}

/** One move applied to the whole map. */
export function applyMove(map: Deferrals, id: string, from: string | null | undefined, to: string | null | undefined, todayIso: string): Deferrals {
  const next = { ...map };
  const entry = recordMove(map[id], from, to, todayIso);
  if (entry) next[id] = entry;
  else delete next[id];
  return pruneDeferrals(next, todayIso);
}

/** A stored map, checked field by field; anything odd is dropped. */
export function parseDeferrals(raw: unknown): Deferrals {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Deferrals = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const d = typeof v === "string" ? safeJson(v) : v;
    if (!ID.test(id) || !d || typeof d !== "object") continue;
    const { n, at } = d as { n?: unknown; at?: unknown };
    if (typeof n === "number" && Number.isInteger(n) && n > 0 && n < 10_000 && typeof at === "string" && DAY.test(at)) out[id] = { n, at };
  }
  return out;
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Puts each task's count on it (`Task.deferrals`), leaving tasks never moved untouched. */
export function attachDeferrals(tasks: Task[], map: Deferrals): Task[] {
  return tasks.map((t) => (t.id && map[t.id] ? { ...t, deferrals: map[t.id].n } : t));
}

export const isStuck = (n: number | undefined): boolean => (n ?? 0) >= STUCK_AT;

/** The quiet marker: "moved 3×". Neutral on purpose: a fact, not a scolding. */
export const movedLabel = (n: number): string => `moved ${n}×`;

/** Splits the bulk "move the rest" list: stuck tasks are held back for a real decision. */
export function splitStuck<T extends { deferrals?: number }>(tasks: T[]): { movable: T[]; held: T[] } {
  return { movable: tasks.filter((t) => !isStuck(t.deferrals)), held: tasks.filter((t) => isStuck(t.deferrals)) };
}

/** Where "Someday" puts a task: a project named Someday, else a label, else just no date. */
export type SomedayTarget = { kind: "project"; id: string } | { kind: "label"; name: string } | { kind: "none" };

export function somedayTarget(projects: Pick<Project, "id" | "name">[], labels: string[]): SomedayTarget {
  const project = projects.find((p) => p.name.trim().toLowerCase() === "someday");
  if (project) return { kind: "project", id: project.id };
  const label = labels.find((l) => l.trim().toLowerCase() === "someday");
  return label ? { kind: "label", name: label } : { kind: "none" };
}

/** The PATCH that parks a task for someday, and the PATCH that brings it back. */
export function somedayChange(task: Task, target: SomedayTarget): { patch: Record<string, unknown>; undo: Record<string, unknown>; text: string } {
  const dateBack = revertPatch(task, { date: null }) ?? {};
  if (target.kind === "project") {
    return {
      patch: { projectId: target.id, date: null },
      undo: { ...(revertPatch(task, { projectId: target.id }) ?? {}), ...dateBack },
      text: "Moved to Someday",
    };
  }
  if (target.kind === "label") {
    const labels = task.labels ?? [];
    return {
      patch: { labels: labels.includes(target.name) ? labels : [...labels, target.name], date: null },
      undo: { labels, ...dateBack },
      text: `Labelled @${target.name}`,
    };
  }
  return { patch: { date: null }, undo: dateBack, text: "Date removed" };
}
