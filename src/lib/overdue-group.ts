/** The task card's "Overdue" group: which rows go in it and whether it's open. Pure, so it can be tested without a page. */

/** localStorage key for the group's open state, per browser. */
export const OVERDUE_OPEN_KEY = "dashboard_overdue_open";

/**
 * Late rows (overdueDays > 0) come out into their own list, oldest first, so the longest-ignored
 * task leads; ties keep the card's P1→P4 order. Everything else stays in `today`, order untouched.
 */
export function splitOverdue<T extends { overdueDays?: number }>(rows: T[]): { overdue: T[]; today: T[] } {
  const overdue: { row: T; i: number }[] = [];
  const today: T[] = [];
  rows.forEach((row, i) => ((row.overdueDays ?? 0) > 0 ? overdue.push({ row, i }) : today.push(row)));
  overdue.sort((a, b) => (b.row.overdueDays ?? 0) - (a.row.overdueDays ?? 0) || a.i - b.i);
  return { overdue: overdue.map((o) => o.row), today };
}

/** Open unless this browser folded it; anything unreadable counts as open, so late tasks never hide by accident. */
export function readOverdueOpen(raw: string | null | undefined): boolean {
  return raw !== "closed";
}

export function storedOverdueOpen(open: boolean): string {
  return open ? "open" : "closed";
}

/** Only tasks with an id can be moved; sample rows can't. */
export function reschedulable<T extends { id?: string }>(tasks: T[]): (T & { id: string })[] {
  return tasks.filter((t): t is T & { id: string } => typeof t.id === "string" && t.id.length > 0);
}

/** The undo toast and the partial-failure line after "Reschedule all to today". */
export function rescheduleText(moved: number, of: number): { toast: string; error: string | null } {
  const toast = `Moved ${moved} ${moved === 1 ? "task" : "tasks"} to today`;
  return { toast, error: moved < of ? `Moved ${moved} of ${of}. The rest are still overdue.` : null };
}
