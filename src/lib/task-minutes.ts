/**
 * How long a task is assumed to take: its Todoist duration, else one shared default. Every place
 * that turns tasks into time (the day note, the plan, tomorrow's load, deadlines at risk, the MCP's
 * focus ranking, today's capacity line) reads it from here, so they can't drift apart.
 */

import type { Task } from "./types";

/** Assumed length of a task with no Todoist duration set. */
export const DEFAULT_TASK_MINUTES = 30;

/** True when the task carries its own duration (not the default guess). */
export function hasEstimate(t: Pick<Task, "durationMinutes">): boolean {
  return typeof t.durationMinutes === "number" && t.durationMinutes > 0;
}

/** The task's duration in minutes, or `DEFAULT_TASK_MINUTES` when none is set. */
export function taskMinutes(t: Pick<Task, "durationMinutes">): number {
  return hasEstimate(t) ? (t.durationMinutes as number) : DEFAULT_TASK_MINUTES;
}
