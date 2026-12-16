/**
 * Deadlines at risk: a task whose Todoist deadline is close and that either has no day set before
 * it, or needs more time than the calendar has free before it. Pure, so the server and the page
 * agree. It only warns: nothing is booked, moved or rescheduled (the owner doesn't time-block).
 */

import { freeSpans } from "./attention";
import type { AgendaEvent, Task, WeekDay } from "./types";

/** Deadlines this many days out (today = 0) or sooner are checked. */
export const RISK_DAYS = 2;
/** Work assumed for a task with no duration set. */
export const DEFAULT_TASK_MINUTES = 30;

export interface DeadlineRisk {
  task: Task;
  /** 0 = the deadline is today. */
  daysLeft: number;
  /** "unplanned": no date on or before the deadline. "room": more work than free time before it. */
  why: "unplanned" | "room";
  /** One short line, e.g. "deadline tomorrow, no date before it". */
  reason: string;
}

/** Whole days from `fromIso` to `toIso` ("YYYY-MM-DD"), negative when `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
  const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** The ISO date `n` days after `iso`. */
export function addDays(iso: string, n: number): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

function dayWord(days: number): string {
  return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

function minutesText(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/**
 * Free minutes on each day, for the "room" check: from the later of now and `dayStart` until
 * `windDown` today, from `dayStart` until `windDown` on later days. A day whose calendar wasn't read
 * gives null, so the check is skipped rather than guessed.
 */
export function freeMinutesByDay(input: {
  todayIso: string;
  nowHour: number;
  agenda: AgendaEvent[];
  week: WeekDay[] | null;
  dayStart: number;
  windDown: number;
}): (iso: string) => number | null {
  const { todayIso, nowHour, agenda, week, dayStart, windDown } = input;
  const sum = (events: AgendaEvent[], from: number) =>
    from >= windDown ? 0 : freeSpans(events, from, windDown, 1).reduce((n, s) => n + s.minutes, 0);
  return (iso) => {
    if (iso === todayIso) return sum(agenda, Math.max(nowHour, dayStart));
    const day = week?.find((d) => d.iso === iso);
    return day?.events ? sum(day.events, dayStart) : null;
  };
}

/**
 * Which tasks' deadlines are at risk, soonest first. A task already overdue is left out (it's
 * flagged as overdue), as is one with no deadline or a deadline already past. `free` gives the
 * free minutes of a day (see `freeMinutesByDay`); without it, only the "no date before it" rule runs.
 * Tasks are matched by id, so passing the same task twice (today's list and the deadline read) is fine.
 */
export function deadlineRisk(
  tasks: Task[],
  opts: { todayIso: string; free?: (iso: string) => number | null },
): DeadlineRisk[] {
  const { todayIso, free } = opts;
  const seen = new Set<string>();
  const out: DeadlineRisk[] = [];
  for (const task of tasks) {
    if (!task.deadline || !ISO.test(task.deadline)) continue;
    const key = task.id ?? task.name;
    if (seen.has(key)) continue;
    seen.add(key);
    if ((task.overdueDays ?? 0) > 0) continue;
    const deadline = task.deadline.slice(0, 10);
    const daysLeft = daysBetween(todayIso, deadline);
    if (daysLeft < 0 || daysLeft > RISK_DAYS) continue;

    const due = task.dueDate && ISO.test(task.dueDate) ? task.dueDate.slice(0, 10) : null;
    if (!due || due > deadline) {
      out.push({
        task,
        daysLeft,
        why: "unplanned",
        reason: `deadline ${dayWord(daysLeft)}, ${due ? "due after it" : "no date before it"}`,
      });
      continue;
    }

    if (!free) continue;
    const work = task.durationMinutes && task.durationMinutes > 0 ? task.durationMinutes : DEFAULT_TASK_MINUTES;
    let room = 0;
    let known = true;
    for (let d = 0; d <= daysLeft; d++) {
      const m = free(addDays(todayIso, d));
      if (m === null) {
        known = false;
        break;
      }
      room += m;
    }
    if (known && work > room) {
      out.push({
        task,
        daysLeft,
        why: "room",
        reason: `needs ${minutesText(work)}, ${room ? `${minutesText(room)} free` : "no free time"} before its deadline`,
      });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || (a.why === b.why ? 0 : a.why === "unplanned" ? -1 : 1));
}
