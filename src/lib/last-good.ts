import { formatHour } from "./format";
import { decimalHourInZone } from "./time";

/**
 * "Last good data": when a live read fails, a card keeps what the source said the last time it
 * answered, labeled "As of 9:12", instead of going blank. Pure; the one store lives in server
 * memory (`dashboard-data.ts`), per instance, never in Redis or on disk, since tasks and events
 * must not be persisted. The demo never reaches it.
 */

/** Old enough that "as of" stops helping: the card shows its error instead. */
export const LAST_GOOD_MAX_MS = 3 * 60 * 60_000;

/** The slices that can fall back to their last good read. */
export type LastGoodSlice = "tasks" | "calendar";

export interface Kept<T> {
  value: T;
  /** When the source last answered (epoch ms). */
  at: number;
}

interface Entry extends Kept<unknown> {
  scope: string;
}

/**
 * One entry per slice: the newest live read. `scope` names what the read was for (the day and
 * timezone), so yesterday's tasks or another place's day never stand in for today's.
 */
export class LastGood {
  private entries = new Map<LastGoodSlice, Entry>();

  keep<T>(slice: LastGoodSlice, scope: string, value: T, now: number): void {
    this.entries.set(slice, { value, at: now, scope });
  }

  recall<T>(slice: LastGoodSlice, scope: string, now: number, maxMs = LAST_GOOD_MAX_MS): Kept<T> | null {
    const entry = this.entries.get(slice);
    if (!entry) return null;
    if (now - entry.at > maxMs) {
      // Too old to be useful, and not worth holding in memory.
      this.entries.delete(slice);
      return null;
    }
    if (entry.scope !== scope || entry.at > now) return null;
    return { value: entry.value as T, at: entry.at };
  }

  clear(): void {
    this.entries.clear();
  }
}

/** What a read covers: the viewer's day in their timezone. */
export function lastGoodScope(dayIso: string, timezone: string): string {
  return `${dayIso}|${timezone}`;
}

/**
 * Settles one read with the last-good fallback: a live answer is kept for next time; a failure
 * hands back the kept copy (with when it was read), or null when there's none fresh enough.
 */
export function withLastGood<T>(
  store: LastGood,
  slice: LastGoodSlice,
  scope: string,
  read: { value: T; live: boolean },
  now: number,
): Kept<T> | null {
  if (read.live) {
    store.keep(slice, scope, read.value, now);
    return null;
  }
  return store.recall<T>(slice, scope, now);
}

/** "As of 9:12am" in the viewer's timezone, following ⚙ Time. */
export function asOfText(at: number, timezone: string, use24: boolean): string {
  return `As of ${formatHour(decimalHourInZone(new Date(at), timezone), use24)}`;
}
