/** When a day reads as heavy. Pure and client-safe: the week strip and the night review share it. */

import { DEFAULT_TASK_MINUTES } from "./task-minutes";

/** Booked hours + estimated task time at or past this reads as a heavy day. */
export const HEAVY_HOURS = 6;

export function isHeavy(booked: number | null, tasksDue: number | null): boolean {
  const load = (booked ?? 0) + ((tasksDue ?? 0) * DEFAULT_TASK_MINUTES) / 60;
  return load >= HEAVY_HOURS;
}
