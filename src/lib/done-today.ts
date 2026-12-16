/**
 * "Today in review": what was finished today, read from Todoist's completed tasks. Read only.
 * Pure, so the day boundary and the wording are tested without Todoist.
 */

import { decimalHourInZone, isoDateInZone } from "./time";

export interface DoneTask {
  id: string;
  name: string;
  /** Decimal hour it was finished, in the viewer's day. */
  at: number;
}

/** The fields of a Todoist completed item this reads. */
export interface CompletedItem {
  id: string;
  content: string;
  completed_at: string | null;
  is_deleted?: boolean;
}

/** Demo mode's list, so the footer and the night review can be tried. */
export const SAMPLE_DONE_TODAY: DoneTask[] = [
  { id: "sample-done-1", name: "Send the slide notes", at: 10.5 },
  { id: "sample-done-2", name: "Book the dentist", at: 9.25 },
];

/** Today's finished tasks, newest first, one row per task (a repeating task finished twice counts once). */
export function pickDoneToday(items: CompletedItem[], todayIso: string, timezone: string): DoneTask[] {
  const seen = new Set<string>();
  const out: DoneTask[] = [];
  const sorted = items
    .filter((i) => i.completed_at && !i.is_deleted && !Number.isNaN(Date.parse(i.completed_at)))
    .sort((a, b) => Date.parse(b.completed_at as string) - Date.parse(a.completed_at as string));
  for (const i of sorted) {
    const when = new Date(i.completed_at as string);
    if (isoDateInZone(when, timezone) !== todayIso || seen.has(i.id)) continue;
    seen.add(i.id);
    out.push({ id: i.id, name: i.content, at: decimalHourInZone(when, timezone) });
  }
  return out;
}

/** "3 done today"; null for none, so the footer says nothing rather than "0 done". */
export function doneTodayLabel(count: number): string | null {
  return count > 0 ? `${count} done today` : null;
}

/** The first rows of the list and how many more there are. */
export function doneTodayShown(done: DoneTask[], max = 5): { shown: DoneTask[]; more: number } {
  return { shown: done.slice(0, max), more: Math.max(0, done.length - max) };
}

/** The night review's opening line. */
export function todayInReviewLine(count: number): string {
  if (count === 0) return "Nothing checked off today. That happens; tomorrow is planned from here.";
  return `You finished ${count === 1 ? "one task" : `${count} tasks`} today.`;
}
