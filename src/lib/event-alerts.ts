/** Which events to alert for. Pure, so it can be tested without a browser. */

import { formatHour } from "./format";
import type { AgendaEvent } from "./types";

/** How long before an event its alert goes out, when the event has no reminder of its own. */
export const ALERT_MINUTES = 10;
/** A reminder further ahead than this (a day-before email, say) doesn't set the alert's lead. */
export const MAX_REMINDER_MINUTES = 60;

/**
 * An event's reminders in minutes, as Google applies them: the calendar's defaults when the event
 * uses them, else its own overrides. Shared by the agenda (for alerts) and the event card.
 */
export function eventReminders(
  reminders: { useDefault?: boolean; overrides?: { minutes?: number }[] } | undefined,
  calendarDefaults: readonly number[] = [],
): number[] {
  const minutes = reminders?.useDefault ? [...calendarDefaults] : (reminders?.overrides ?? []).flatMap((r) => (r.minutes == null ? [] : [r.minutes]));
  return minutes.filter((m) => Number.isFinite(m) && m >= 0).sort((a, b) => a - b);
}

/**
 * Minutes ahead an event's alert goes out: its nearest Google reminder within the hour (at least one
 * minute, so an "at start" reminder still fires), else `ALERT_MINUTES`.
 */
export function alertLead(e: Pick<AgendaEvent, "reminders">): number {
  const near = (e.reminders ?? []).find((m) => m <= MAX_REMINDER_MINUTES);
  return near === undefined ? ALERT_MINUTES : Math.max(1, near);
}

/** Only events you're going to: not declined, not still unanswered. Free ones aren't commitments. */
const alertable = (e: AgendaEvent) => !e.free && !e.allDay && e.response !== "declined" && e.response !== "needsAction";

/** Includes the start, so an event moved to a new time alerts again. */
export const alertKey = (iso: string, e: AgendaEvent) => `${iso}|${e.id ?? e.name}|${e.start}`;

/** Events starting within their alert's lead time that haven't alerted yet. */
export function dueAlerts(agenda: AgendaEvent[], nowHour: number, iso: string, sent: ReadonlySet<string>): AgendaEvent[] {
  return agenda.filter((e) => alertable(e) && e.start >= nowHour && e.start - nowHour <= alertLead(e) / 60 && !sent.has(alertKey(iso, e)));
}

export function alertBody(e: AgendaEvent, nowHour: number, use24: boolean): string {
  const minutes = Math.round((e.start - nowHour) * 60);
  const when = minutes <= 0 ? "Starting now" : `In ${minutes} min`;
  return [`${when}, ${formatHour(e.start, use24)}`, e.location].filter(Boolean).join(" · ");
}

/** Only a real https link opens from a notification click. */
export const safeLink = (url?: string) => (url && /^https:\/\//i.test(url) ? url : undefined);
