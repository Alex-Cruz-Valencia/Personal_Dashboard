/**
 * The weekly review (C3): once a week, a guided pass over what got done, what slipped, the shape of
 * next week and what's still waiting to be clarified. Pure, so the timing and the summaries can be
 * tested without a page. The pass itself is `WeeklyReview.tsx`; it suggests and never books time.
 */

import type { Task, WeekDay } from "./types";

/** `week.ts` has the same helper, but it imports the server-only calendar reader. */
function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Which day the quiet prompt appears: Friday afternoon (default), Sunday afternoon, or never. */
export type WeeklyReviewDay = "fri" | "sun" | "off";
export const WEEKLY_REVIEW_DAYS: readonly WeeklyReviewDay[] = ["fri", "sun", "off"];

/** ⌘K dispatches this on My day to open the review in place; other pages link to `/?review=week`. */
export const WEEKLY_EVENT = "dashboard:weekly-review";

/** The prompt shows from this hour on the chosen day: afternoon, when the week's work is mostly in. */
export const WEEKLY_FROM_HOUR = 15;

/** A task finished this week, as Todoist reports it (read-only). */
export interface CompletedTask {
  id: string;
  name: string;
  /** Local ISO date it was completed. */
  day: string;
  project?: string;
  projectColor?: string;
}

/** 0 = Sunday … 6 = Saturday, for a local ISO date. */
export function weekdayOf(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

/** The Monday that starts `iso`'s week (Monday-first, like Todoist's "next week"). */
export function weekStartIso(iso: string): string {
  return addDays(iso, -((weekdayOf(iso) + 6) % 7));
}

/** Next week's Monday: where "Next week" moves a slipped task. */
export function nextMondayIso(iso: string): string {
  return addDays(weekStartIso(iso), 7);
}

/**
 * Whether the prompt is offered now. Friday: from the afternoon through the weekend, so a busy
 * Friday doesn't lose it. Sunday: from the afternoon to midnight. The slot (`weeklySlot`) keeps it
 * to once a week.
 */
export function weeklyReviewDue(day: WeeklyReviewDay, todayIso: string, nowHour: number): boolean {
  const wd = weekdayOf(todayIso);
  if (day === "fri") return (wd === 5 && nowHour >= WEEKLY_FROM_HOUR) || wd === 6 || wd === 0;
  if (day === "sun") return wd === 0 && nowHour >= WEEKLY_FROM_HOUR;
  return false;
}

/** Names this week's review, so "Later" or finishing hides the prompt until next week's. */
export const weeklySlot = (todayIso: string) => `${weekStartIso(todayIso)}:week`;

/** Overdue tasks, oldest first: the longest-ignored one gets the first decision. */
export function slippedTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.id && (t.overdueDays ?? 0) > 0)
    .sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0));
}

/** The days after today from the week strip: what "next week" can show without another read. */
export function aheadDays(week: WeekDay[] | null, todayIso: string): WeekDay[] {
  return (week ?? []).filter((d) => d.iso > todayIso);
}

/** One line on the week ahead: which days are heavy, or that none are. Null when nothing was read. */
export function weekShapeLine(days: WeekDay[]): string | null {
  const read = days.filter((d) => d.bookedHours !== null || d.tasksDue !== null);
  if (!read.length) return null;
  const heavy = read.filter((d) => d.heavy).map((d) => d.name);
  const booked = read.reduce((sum, d) => sum + (d.bookedHours ?? 0), 0);
  const hours = `${roundHalf(booked)}h booked`;
  if (!heavy.length) return `${hours}, no heavy days.`;
  return `${hours}. Heavy: ${listWords(heavy)}.`;
}

/** Completed tasks grouped by project, biggest first, plus how many were finished on each day. */
export function doneSummary(items: CompletedTask[]): {
  count: number;
  projects: { name: string; color?: string; count: number }[];
  byDay: Record<string, number>;
} {
  const projects = new Map<string, { name: string; color?: string; count: number }>();
  const byDay: Record<string, number> = {};
  for (const t of items) {
    const name = t.project ?? "No project";
    const p = projects.get(name) ?? { name, color: t.projectColor, count: 0 };
    p.count += 1;
    projects.set(name, p);
    byDay[t.day] = (byDay[t.day] ?? 0) + 1;
  }
  return {
    count: items.length,
    projects: [...projects.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    byDay,
  };
}

/** The prompt's sentence: counts only, nothing about the tasks themselves. */
export function weeklyPromptText(slipped: number, clarify: number | null): string {
  const parts = [
    slipped ? `${slipped} slipped` : null,
    clarify ? `${clarify} to clarify` : null,
  ].filter(Boolean);
  return parts.length ? `Weekly review: ${parts.join(", ")}. Close out the week?` : "Weekly review: close out the week?";
}

/** What the end screen says about the pass ("2 moved · 1 to Someday · 1 deleted"). */
export function weeklyClosing(c: { moved: number; someday: number; deleted: number }): string {
  return [
    c.moved ? `${c.moved} moved` : null,
    c.someday ? `${c.someday} to Someday` : null,
    c.deleted ? `${c.deleted} deleted` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const roundHalf = (n: number) => Math.round(n * 2) / 2;

function listWords(words: string[]): string {
  if (words.length <= 2) return words.join(" and ");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
