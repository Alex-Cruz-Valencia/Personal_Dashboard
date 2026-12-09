/**
 * Clarify's session helpers. Pure, so they're tested directly.
 * - "Later": an item hidden until a given day, kept in this browser only
 *   (localStorage `dashboard_clarify_later`); it never touches Todoist or Gmail.
 * - The end-of-session summary: what each cleared item became, grouped.
 */

export const LATER_KEY = "dashboard_clarify_later";
/** No more than this many hidden items are remembered; the oldest go first. */
const MAX_LATER = 200;

/** Item id → the first day ("YYYY-MM-DD") it shows again. */
export type LaterMap = Record<string, string>;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A stored value → a clean map, without days that have already come. */
export function readLater(raw: string | null, todayIso: string): LaterMap {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: LaterMap = {};
  for (const [id, day] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof day === "string" && ISO.test(day) && day > todayIso && id.length <= 200) out[id] = day;
  }
  return out;
}

/** "YYYY-MM-DD" one day on. */
export function nextDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Hide `id` until tomorrow; the map stays small. */
export function addLater(map: LaterMap, id: string, todayIso: string): LaterMap {
  const entries = Object.entries({ ...map, [id]: nextDay(todayIso) });
  return Object.fromEntries(entries.slice(-MAX_LATER));
}

export function dropLater(map: LaterMap, id: string): LaterMap {
  const { [id]: _gone, ...rest } = map;
  void _gone;
  return rest;
}

export const isLater = (map: LaterMap, id: string, todayIso: string) => Boolean(map[id] && map[id] > todayIso);

/**
 * What the session did, for the end screen: identical results grouped and counted, most first.
 * `results` are the toast texts ("Task added, email cleared"); an empty one means "Cleared".
 */
export function sessionSummary(results: string[]): { text: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of results) {
    const text = r.trim() || "Cleared";
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts.entries()].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}
