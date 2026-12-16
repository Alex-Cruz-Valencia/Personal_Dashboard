/**
 * Ambient's glance line: one quiet line under the full-screen clock with the next event as a
 * relative time ("Standup in 12 min") and how many things need you (the attention chips' total).
 * Pure, so it can be tested and reasoned about apart from the screen.
 */

import { attentionChips, upNext, type AttentionItem } from "./attention";
import { minutesLabel } from "./plan";
import type { AmbientGlanceChoice } from "./settings";
import type { AgendaEvent, DashboardData, Reply, Task, Waiting } from "./types";

/** At or under this many minutes before a start, the line steps up (accent, larger). Statically: no motion, no sound. */
export const NEAR_MINUTES = 10;

export interface GlanceEvent {
  text: string;
  /** Starting within NEAR_MINUTES. */
  near: boolean;
  event: AgendaEvent;
}

export interface AmbientGlance {
  event: GlanceEvent | null;
  /** How many things need you, and the words for it; null when it can't be trusted (a source isn't live) or is zero. */
  needs: { count: number; text: string } | null;
}

/** The rolled-up count the attention strip shows, one number across its chips. */
export function needsYouCount(items: AttentionItem[]): number {
  return attentionChips(items).reduce((sum, c) => sum + c.count, 0);
}

/**
 * The line's content at `nowHour`. `agenda` is null when the calendar isn't live, `needs` when the
 * count isn't (either way that half is left out, never filled with samples). Null when there's
 * nothing to say or the line is off.
 */
export function ambientGlance(input: {
  agenda: AgendaEvent[] | null;
  needs: number | null;
  nowHour: number;
  choice: AmbientGlanceChoice;
}): AmbientGlance | null {
  if (input.choice === "off") return null;
  const timesOnly = input.choice === "times";
  const next = input.agenda ? upNext(input.agenda, input.nowHour) : null;
  let event: GlanceEvent | null = null;
  if (next) {
    const span = minutesLabel(next.minutes);
    const name = timesOnly ? null : next.name.trim() || null;
    event =
      next.mode === "next"
        ? { text: name ? `${name} in ${span}` : `Next event in ${span}`, near: next.minutes <= NEAR_MINUTES, event: next.event }
        : { text: name ? `${name} · ${span} left` : `Event under way · ${span} left`, near: false, event: next.event };
  }
  const n = input.needs ?? 0;
  const needs = n > 0 ? { count: n, text: `${n} need${n === 1 ? "s" : ""} you` } : null;
  if (!event && !needs) return null;
  return { event, needs };
}

/** What Ambient needs to build the line in the browser, where "It's fine" and reply snoozes live. */
export interface GlanceSource {
  choice: AmbientGlanceChoice;
  /** Today's agenda, or null when the calendar isn't live. */
  agenda: AgendaEvent[] | null;
  /** The attention strip's inputs, or null when a source it counts isn't live (failed, or the demo). */
  needs: { tasks: Task[]; replies: Reply[]; waiting: Waiting[]; okShared: string[] } | null;
}

/**
 * Only live data reaches the line: the demo's sample rows and a failed read show nothing, and a
 * source that isn't set up simply counts nothing.
 */
export function glanceSource(data: DashboardData, choice: AmbientGlanceChoice): GlanceSource | null {
  if (choice === "off" || data.demo) return null;
  const { calendar, tasks, email } = data.sources;
  const live = (s: string) => s === "live";
  const counted = [calendar, tasks, email];
  const needsOk = counted.every((s) => s !== "mock") && counted.some(live);
  return {
    choice,
    agenda: live(calendar) ? data.agenda : null,
    needs: needsOk
      ? {
          tasks: live(tasks) ? data.tasks : [],
          replies: live(email) ? data.replies : [],
          waiting: live(email) ? data.waiting : [],
          okShared: data.okConflicts,
        }
      : null,
  };
}
