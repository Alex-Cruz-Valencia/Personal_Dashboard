/**
 * "Day closed": finishing the night review puts the day away until morning. Pure, so the rule is
 * tested here; `day-closed-state.ts` keeps the stored day in this browser.
 */

/** The day before `iso`, as "YYYY-MM-DD". */
function dayBefore(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Closed from the moment it's closed until `morningHour` the next day: the same evening, and
 * after midnight until morning. `closedOn` is the day that was closed, or null.
 */
export function isDayClosed(closedOn: string | null, todayIso: string, nowHour: number, morningHour: number): boolean {
  if (!closedOn) return false;
  if (closedOn === todayIso) return nowHour >= morningHour;
  return closedOn === dayBefore(todayIso) && nowHour < morningHour;
}

/** Whether finishing this review closes the day: only the night one, with nothing skipped. */
export const closesDay = (mode: "morning" | "night", left: number): boolean => mode === "night" && left === 0;

/** The evening being closed: after midnight but before morning, that's still yesterday's. */
export const closedDayFor = (todayIso: string, nowHour: number, morningHour: number): string =>
  nowHour < morningHour ? dayBefore(todayIso) : todayIso;
