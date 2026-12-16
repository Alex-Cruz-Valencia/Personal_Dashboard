/**
 * The browser tab's title on My day as a glance: "Standup in 12m · 2 due · 1 late".
 * Pure, so it can be tested without a page. Counts only by default, so a shared screen shows
 * no names; Focus owns the title while a session runs (the caller checks that).
 */

import { upNext } from "./attention";
import type { TabTitle } from "./settings";
import type { AgendaEvent } from "./types";

export interface TabGlanceInput {
  mode: TabTitle;
  /** Privacy mode: never a name, whatever the setting says. */
  privacy: boolean;
  /** Today's events, or null when the calendar isn't live (then no event part). */
  agenda: AgendaEvent[] | null;
  nowHour: number;
  /** Open tasks, or null when tasks aren't live (then no task part). */
  tasks: { overdueDays?: number }[] | null;
}

/** Longest event name the tab shows before it's cut. */
export const TAB_NAME_MAX = 24;

/** "12m", "1h", "1h 5m". */
export function shortSpan(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

function clip(name: string): string {
  const one = name.replace(/\s+/g, " ").trim();
  return one.length > TAB_NAME_MAX ? `${one.slice(0, TAB_NAME_MAX - 1).trimEnd()}…` : one;
}

/** The title, or null when there's nothing live to say (the page keeps its own title). */
export function tabGlance({ mode, privacy, agenda, nowHour, tasks }: TabGlanceInput): string | null {
  if (mode === "off") return null;
  const parts: string[] = [];

  const next = agenda ? upNext(agenda, nowHour) : null;
  if (next) {
    const named = mode === "names" && !privacy && next.name.trim() ? clip(next.name) : null;
    const span = shortSpan(next.minutes);
    parts.push(next.mode === "now" ? `${named ?? "Event"} ends in ${span}` : `${named ?? "Event"} in ${span}`);
  }

  if (tasks) {
    const late = tasks.filter((t) => (t.overdueDays ?? 0) > 0).length;
    const due = tasks.length - late;
    if (due) parts.push(`${due} due`);
    if (late) parts.push(`${late} late`);
  }

  return parts.length ? parts.join(" · ") : null;
}
