/**
 * Joins events from other calendars (work, school, read through Composio) into the dashboard's
 * own agenda without showing one meeting twice. Pure, tested directly.
 *
 * Two events are the same meeting when they share an invitation (iCalUID) and start, or when
 * they have the same name, start and end: a copy someone made by hand, or a calendar that
 * re-issues invitations under its own id. The dashboard's own copy always wins, since it's the
 * one that can be opened and edited here.
 *
 * After a reschedule, a calendar read a few minutes ago still has the old time. Those copies are
 * dropped first (`event-copies.ts`), so a moved meeting shows once, where it is now.
 */

import { dropStaleCopies } from "@/lib/event-copies";
import type { AgendaEvent } from "@/lib/types";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Minutes, so float noise from decimal hours can't split one meeting in two. */
const at = (h: number) => Math.round(h * 60);

function keys(e: AgendaEvent): string[] {
  const out = [`n|${norm(e.name)}|${at(e.start)}|${at(e.end)}|${e.allDay ? 1 : 0}`];
  if (e.uid) out.push(`u|${e.uid}|${e.allDay ? "day" : at(e.start)}`);
  return out;
}

/**
 * Several days at once: `primary[d]` with every calendar's `extras[c][d]` joined on. Seeing the
 * days together is what lets a meeting moved to another day leave its old one. A `null` day
 * (couldn't be read) stays null.
 */
export function mergeDays<D extends AgendaEvent[] | null>(primary: D[], extras: AgendaEvent[][][]): D[] {
  if (!extras.length) return primary;
  const items = [primary, ...extras].flatMap((days, source) =>
    days.flatMap((list, day) => (list ?? []).map((event) => ({ source, day, event }))),
  );
  const current = new Set(
    dropStaleCopies(items, ({ source, day, event: e }) => ({ source, ...e.copy, at: `${day}|${at(e.start)}` })).map((i) => i.event),
  );
  const keep = (list: AgendaEvent[]) => (list.every((e) => current.has(e)) ? list : list.filter((e) => current.has(e)));
  return primary.map((list, d) => (list ? mergeSameTime(keep(list), ...extras.map((days) => keep(days[d] ?? []))) : list) as D);
}

/** `primary` plus every event of `extra` that isn't already there, earliest first. */
export function mergeAgendas(primary: AgendaEvent[], ...extra: AgendaEvent[][]): AgendaEvent[] {
  return mergeDays([primary], extra.map((list) => [list]))[0];
}

function mergeSameTime(primary: AgendaEvent[], ...extra: AgendaEvent[][]): AgendaEvent[] {
  const seen = new Set<string>();
  primary.forEach((e) => keys(e).forEach((k) => seen.add(k)));
  const added: AgendaEvent[] = [];
  for (const list of extra) {
    for (const e of list) {
      const ks = keys(e);
      if (ks.some((k) => seen.has(k))) continue;
      ks.forEach((k) => seen.add(k));
      added.push(e);
    }
  }
  if (!added.length) return primary;
  return [...primary, ...added].sort((a, b) => a.start - b.start);
}
