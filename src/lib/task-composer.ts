/**
 * Date logic for the Todoist-style task composer (`TaskComposer.tsx`): the color a date chip wears,
 * the deadline's "In 4 days", the month grid, and the deadline shortcuts measured from the task's date.
 * Pure, calendar arithmetic on "YYYY-MM-DD" strings in UTC, so no time zone can shift a day.
 */

const DAY_MS = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function addDays(iso: string, days: number): string {
  return new Date(at(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Same day of the month, n months on; a day that month lacks lands on its last day (Jan 31 → Feb 28). */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((at(toIso) - at(fromIso)) / DAY_MS);
}

/** The day part of a due ("2026-12-12" or "2026-12-12 15:00"); null for typed text like "every mon". */
export function dueDay(due: string): string | null {
  return /^(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?$/.exec(due)?.[1] ?? null;
}
export function dueTime(due: string): string {
  return /^\d{4}-\d{2}-\d{2} (\d{2}:\d{2})$/.exec(due)?.[1] ?? "";
}

/** Todoist colors a date by how near it is: late red, today green, tomorrow orange, this week purple. */
export type DateTone = "late" | "today" | "tomorrow" | "week" | "later";
export function dateTone(iso: string, todayIso: string): DateTone {
  const n = daysBetween(todayIso, iso);
  return n < 0 ? "late" : n === 0 ? "today" : n === 1 ? "tomorrow" : n < 7 ? "week" : "later";
}

/** "Dec 15" this year, "Jan 20, 2027" any other. */
export function shortDate(iso: string, todayIso: string): string {
  const d = new Date(at(iso));
  const other = iso.slice(0, 4) !== todayIso.slice(0, 4);
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...(other ? { year: "numeric" } : {}) });
}

/** The date chip's text: Today, Tomorrow, the weekday within a week, else the date; plus a time. */
export function dateChip(due: string, todayIso: string): string {
  const day = dueDay(due);
  if (!day) return due; // typed, e.g. "every mon"
  const n = daysBetween(todayIso, day);
  const name =
    n === 0
      ? "Today"
      : n === 1
        ? "Tomorrow"
        : n === -1
          ? "Yesterday"
          : n > 1 && n < 7
            ? new Date(at(day)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })
            : shortDate(day, todayIso);
  const t = dueTime(due);
  if (!t) return name;
  const [h, m] = t.split(":").map(Number);
  return `${name} ${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/** The deadline chip's text, as Todoist writes it: "Today", "Tomorrow", "In 4 days", "2 days ago". */
export function deadlineChip(iso: string, todayIso: string): string {
  const n = daysBetween(todayIso, iso);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n > 1 && n <= 14) return `In ${n} days`;
  if (n < -1 && n >= -14) return `${-n} days ago`;
  return shortDate(iso, todayIso);
}

/** Deadline shortcuts: from the task's date when it has one (as Todoist offers), else from today. */
export function deadlineShortcuts(due: string, todayIso: string): { label: string; date: string }[] {
  const base = dueDay(due);
  if (!base) {
    return [
      { label: "Today", date: todayIso },
      { label: "Tomorrow", date: addDays(todayIso, 1) },
      { label: "In a week", date: addDays(todayIso, 7) },
    ];
  }
  return [
    { label: "3 days after date", date: addDays(base, 3) },
    { label: "1 week after date", date: addDays(base, 7) },
    { label: "1 month after date", date: addMonths(base, 1) },
  ];
}

/** A month as weeks starting Sunday; days outside the month are null. `month` is "YYYY-MM". */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(month: string, n: number): string {
  return addMonths(`${month}-01`, n).slice(0, 7);
}

export function monthName(month: string): string {
  return new Date(at(`${month}-01`)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
}

/** Repeat presets, as Todoist due strings; Todoist parses and keeps them. */
export function repeatOptions(due: string, todayIso: string): { label: string; due: string }[] {
  const day = dueDay(due) ?? todayIso;
  const wd = new Date(at(day)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
  const dom = Number(day.slice(8));
  const t = dueTime(due);
  const tail = t ? ` at ${t}` : "";
  const start = day === todayIso ? "" : ` starting ${day}`;
  return [
    { label: "Every day", due: `every day${tail}${start}` },
    { label: `Every week on ${wd}`, due: `every ${wd.toLowerCase()}${tail}` },
    { label: "Every weekday (Mon–Fri)", due: `every weekday${tail}${start}` },
    { label: `Every month on the ${ordinal(dom)}`, due: `every ${ordinal(dom)}${tail}` },
  ];
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}
