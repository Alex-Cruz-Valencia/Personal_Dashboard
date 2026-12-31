/**
 * Which copies of a moved event are out of date. Pure, tested directly.
 *
 * One meeting can be read from several calendars, each refreshed on its own schedule. After a
 * reschedule the slower ones still hold the old time, so the copies no longer share a start and
 * the meeting shows twice. A copy is recognized by its invitation and occurrence instead, which a
 * move doesn't change.
 */

export interface Copy {
  /** The calendar it was read from: only copies from different calendars are compared. */
  source: number | string;
  /** Invitation + occurrence (`copyKey`); without one, an event is never dropped. */
  key?: string;
  /** The invitation's revision (iCalendar SEQUENCE): it goes up when the event is rescheduled. */
  sequence?: number;
  /** When it starts, in any form that is equal for equal times. */
  at: string | number;
}

/**
 * The same for every copy of one occurrence, wherever it has been moved to. `originalDay` is the
 * local day a repeating event's occurrence was first due; its time is left out, because moving the
 * whole series changes it.
 */
export function copyKey(uid: string | undefined, originalDay: string | undefined): string | undefined {
  return uid ? `${uid}|${originalDay ?? "one"}` : undefined;
}

/**
 * `items` without the copies whose time is out of date. The highest revision is right; on a tie,
 * the calendar listed first. Copies that agree with it all stay, for the usual same-time
 * de-duplication, and so does everything within one calendar (a series can repeat in a day).
 */
export function dropStaleCopies<T>(items: T[], read: (item: T) => Copy): T[] {
  const groups = new Map<string, Copy[]>();
  const copies = items.map(read);
  for (const c of copies) {
    if (!c.key) continue;
    const g = groups.get(c.key);
    if (g) g.push(c);
    else groups.set(c.key, [c]);
  }
  const right = new Map<string, Set<string | number>>();
  for (const [key, group] of groups) {
    if (group.every((c) => c.source === group[0].source)) continue;
    const best = group.reduce((a, b) => ((b.sequence ?? 0) > (a.sequence ?? 0) ? b : a));
    right.set(key, new Set(group.filter((c) => c.source === best.source).map((c) => c.at)));
  }
  if (!right.size) return items;
  return items.filter((_, i) => {
    const times = copies[i].key ? right.get(copies[i].key as string) : undefined;
    return !times || times.has(copies[i].at);
  });
}
