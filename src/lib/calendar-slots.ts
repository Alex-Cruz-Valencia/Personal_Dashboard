import { freeSpans } from "./attention";
import type { AgendaEvent } from "./types";

/**
 * "Put on calendar…" (C22, WCAG 2.5.7): the click and keyboard way to do what dragging a task onto
 * the day does. It offers today's free stretches that the task fits in, from `freeSpans`, each
 * starting at the gap's start (or now, rounded up to the quarter hour). Nothing is suggested or
 * booked on its own: the menu only lists, and a click makes the same event a drop would.
 */

export interface Slot {
  start: number;
  end: number;
  /** How long the free stretch runs from `start`, in minutes. */
  freeMinutes: number;
}

const QUARTER = 0.25;

/** `h` rounded up to the next quarter hour (9.1 → 9.25; 9.25 stays). */
export function nextQuarter(h: number): number {
  return Math.ceil(h / QUARTER - 1e-9) * QUARTER;
}

/**
 * The slots a task of `minutes` fits in, from now until `until` (wind down, or midnight once it's
 * past), at most `max`. A gap long enough for two gets a second, later start an hour on, so a long
 * empty afternoon isn't only "right now".
 */
export function calendarSlots(agenda: AgendaEvent[], nowHour: number, minutes: number, until: number, max = 6): Slot[] {
  const from = nextQuarter(nowHour);
  const len = minutes / 60;
  if (from + len > until) return [];
  const out: Slot[] = [];
  for (const gap of freeSpans(agenda, from, until, minutes)) {
    const starts = [gap.start];
    const later = nextQuarter(gap.start + 1);
    if (later + len <= gap.end) starts.push(later);
    for (const start of starts) out.push({ start, end: start + len, freeMinutes: Math.round((gap.end - start) * 60) });
  }
  return out.slice(0, max);
}

/** The window "Put on calendar…" looks in: until wind down, or midnight once wind down has passed. */
export function slotWindowEnd(nowHour: number, windDown: number): number {
  return nowHour < windDown ? windDown : 24;
}
