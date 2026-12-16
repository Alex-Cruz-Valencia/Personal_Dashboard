import { takesTime } from "./event-status";
import type { AgendaEvent, WeekDay } from "./types";

/**
 * The calendar widget's list forms (`CalendarAgenda.tsx`): what's left of today as rows, with the free
 * time between them, and the coming days for the wide form's side panel. Pure, so it's tested.
 */

export type AgendaRow =
  | { kind: "event"; event: AgendaEvent; now: boolean }
  | { kind: "free"; start: number; end: number };

/** Shortest gap worth a "Free" row, in hours. */
const MIN_FREE = 0.5;

/**
 * Today's remaining timed events (ongoing first), in start order, with a "free" row for each gap of
 * half an hour or more between now and `endHour` (wind-down). Events marked free in Google and invitations
 * not answered yet are listed but don't fill time, matching the day view's free gaps.
 */
export function agendaRows(agenda: AgendaEvent[], nowHour: number, endHour: number): AgendaRow[] {
  const left = agenda
    .filter((e) => !e.allDay && e.end > nowHour)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const rows: AgendaRow[] = [];
  let cursor = nowHour;
  for (const e of left) {
    const gapEnd = Math.min(e.start, endHour);
    if (takesTime(e) && gapEnd - cursor >= MIN_FREE) rows.push({ kind: "free", start: cursor, end: gapEnd });
    rows.push({ kind: "event", event: e, now: e.start <= nowHour });
    if (takesTime(e)) cursor = Math.max(cursor, e.end);
  }
  if (endHour - cursor >= MIN_FREE) rows.push({ kind: "free", start: cursor, end: endHour });
  return rows;
}

/** The days after today that have something on them, soonest first, at most `max`. */
export function aheadDays(week: WeekDay[] | null, max = 3): WeekDay[] {
  if (!week) return [];
  return week.filter((d) => !d.isToday && (d.events?.length ?? 0) > 0).slice(0, max);
}

/** A day's events for the side panel: all-day first, then timed by start. */
export function dayEvents(day: WeekDay): AgendaEvent[] {
  return [...(day.events ?? [])].sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start - b.start);
}
