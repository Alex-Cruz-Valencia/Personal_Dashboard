/**
 * Today's capacity line for the task card's footer: how much free time the calendar has left before
 * wind-down beside how much today's open tasks add up to, e.g. "3h free before wind-down · ~4h
 * planned, 2 without a duration". Pure. It only informs: nothing is booked, moved or suggested.
 */

import { freeSpans } from "./attention";
import { blockedTasks } from "./plan";
import { DEFAULT_TASK_MINUTES, hasEstimate, taskMinutes } from "./task-minutes";
import type { AgendaEvent, Task } from "./types";

export interface Capacity {
  /** Free minutes on the calendar from now until wind-down (free events and invites hold no time). */
  freeMinutes: number;
  /** Today's open tasks in minutes, with `DEFAULT_TASK_MINUTES` for any without a duration. */
  plannedMinutes: number;
  /** Tasks counted at the default because they carry no duration. */
  unestimated: number;
  /** Tasks counted at all (blocked-on-calendar tasks are left out: their time is already busy). */
  counted: number;
  /** The line itself. */
  text: string;
  /** A longer hover explanation. */
  title: string;
}

/** "45m", "3h", "2h 30m", rounded to five minutes. */
export function hoursLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes / 5) * 5);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/**
 * The line, or null once it's wind-down (the evening has its own review and note). `tasks` are
 * today's open tasks as the card lists them (late ones included: they're on today's list). A task
 * already put on the calendar as a block is left out, since the calendar already counts its time.
 */
export function capacityLine(agenda: AgendaEvent[], tasks: Task[], nowHour: number, windDown: number): Capacity | null {
  if (!(nowHour < windDown)) return null;
  const freeMinutes = freeSpans(agenda, nowHour, windDown, 1).reduce((n, s) => n + s.minutes, 0);
  const blocked = blockedTasks(agenda);
  const open = tasks.filter((t) => !(t.id && blocked.has(t.id)));
  const plannedMinutes = open.reduce((n, t) => n + taskMinutes(t), 0);
  const unestimated = open.filter((t) => !hasEstimate(t)).length;

  const free = freeMinutes > 0 ? `${hoursLabel(freeMinutes)} free before wind-down` : "No free time before wind-down";
  const planned = open.length
    ? ` · ${unestimated ? "~" : ""}${hoursLabel(plannedMinutes)} planned${unestimated ? `, ${unestimated} without a duration` : ""}`
    : "";
  const title = unestimated
    ? `Free time is the calendar's open time until wind-down. Tasks without a duration count as ${DEFAULT_TASK_MINUTES} min.`
    : "Free time is the calendar's open time until wind-down.";
  return { freeMinutes, plannedMinutes, unestimated, counted: open.length, text: free + planned, title };
}
