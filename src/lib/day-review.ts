/** Who the day review covers and when. Pure, so it can be tested without a page. */

import { DEFAULT_TASK_MINUTES } from "./task-minutes";
import type { Task, WeekDay } from "./types";
import { isHeavy } from "./heavy-day";

/** "morning" clears what's late; "night" closes today before it goes late. */
export type ReviewMode = "morning" | "night";

export const reviewMode = (nowHour: number, windDown: number): ReviewMode => (nowHour >= windDown ? "night" : "morning");

/** Oldest first, so the longest-ignored task gets the first decision. */
export function reviewTasks(tasks: Task[], mode: ReviewMode): Task[] {
  return tasks
    .filter((t) => t.id && (mode === "night" || (t.overdueDays ?? 0) > 0))
    .sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0));
}

export function promptText(count: number, mode: ReviewMode): string {
  const n = `${count} ${count === 1 ? "task" : "tasks"}`;
  if (mode === "morning") return `${n} ${count === 1 ? "is" : "are"} overdue.`;
  return `${n} still open today. Plan ${count === 1 ? "it" : "them"} before tomorrow?`;
}

/** The first timed thing tomorrow, for the end of the night review. */
export function firstUp(day: WeekDay | null): { name: string; start: number } | null {
  const first = day?.events?.filter((e) => !e.allDay).sort((a, b) => a.start - b.start)[0];
  return first ? { name: first.name, start: first.start } : null;
}

/** "Done: 2 finished, 3 moved to tomorrow" style counts; empty parts are left out. */
export function closingLine(finished: number, moved: number, removed: number): string {
  const parts = [
    finished ? `${finished} finished` : null,
    moved ? `${moved} moved` : null,
    removed ? `${removed} removed` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}


/** Tomorrow's load while the night review fills it: what's booked, what's due, and whether it's heavy. */
export interface DayLoad {
  /** Booked hours, or null when the calendar isn't live. */
  booked: number | null;
  /** Tasks due, counting the ones moved there tonight; null when the task list isn't live. */
  tasks: number | null;
  /** How many of those were moved there in this review. */
  tonight: number;
  /** Booked time plus the usual estimate per task, in hours. */
  hours: number;
  heavy: boolean;
}

/**
 * `movedIds` are the tasks this review put on tomorrow. The page refreshes behind the review, so
 * some may already be in `day.tasks`; each task counts once.
 */
export function tomorrowLoad(day: WeekDay | null, movedIds: string[]): DayLoad | null {
  if (!day || (day.bookedHours === null && day.tasks === null)) return null;
  const known = new Set((day.tasks ?? []).map((t) => t.id).filter(Boolean));
  const tasks = day.tasks === null ? null : day.tasks.length + movedIds.filter((id) => !known.has(id)).length;
  const booked = day.bookedHours;
  return {
    booked,
    tasks,
    tonight: movedIds.length,
    hours: (booked ?? 0) + ((tasks ?? movedIds.length) * DEFAULT_TASK_MINUTES) / 60,
    heavy: isHeavy(booked, tasks ?? movedIds.length),
  };
}

const hoursText = (h: number) => `${Math.round(h * 2) / 2}h`.replace(".5h", "½h").replace(/^0½h$/, "½h");

/** "5h booked · 7 tasks (3 tonight) · about 8½h in all". */
export function loadLine(load: DayLoad): string {
  const parts: string[] = [];
  if (load.booked !== null) parts.push(`${hoursText(load.booked)} booked`);
  if (load.tasks !== null) {
    const n = `${load.tasks} ${load.tasks === 1 ? "task" : "tasks"}`;
    parts.push(load.tonight ? `${n} (${load.tonight} tonight)` : n);
  }
  if (load.booked !== null && load.tasks) parts.push(`about ${hoursText(load.hours)} in all`);
  return parts.join(" · ");
}
