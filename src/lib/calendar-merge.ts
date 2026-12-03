/**
 * Joins events from other calendars (work, school, read through Composio) into the dashboard's
 * own agenda without showing one meeting twice. Pure, tested directly.
 *
 * Two events are the same meeting when they share an invitation (iCalUID) and start, or when
 * they have the same name, start and end: a copy someone made by hand, or a calendar that
 * re-issues invitations under its own id. The dashboard's own copy always wins, since it's the
 * one that can be opened and edited here.
 */

import type { AgendaEvent } from "@/lib/types";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Minutes, so float noise from decimal hours can't split one meeting in two. */
const at = (h: number) => Math.round(h * 60);

function keys(e: AgendaEvent): string[] {
  const out = [`n|${norm(e.name)}|${at(e.start)}|${at(e.end)}|${e.allDay ? 1 : 0}`];
  if (e.uid) out.push(`u|${e.uid}|${e.allDay ? "day" : at(e.start)}`);
  return out;
}

/** `primary` plus every event of `extra` that isn't already there, earliest first. */
export function mergeAgendas(primary: AgendaEvent[], ...extra: AgendaEvent[][]): AgendaEvent[] {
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
