/**
 * The calendar / task-list width split on wide screens: the calendar's share of the row, in whole
 * percent (the tasks get the rest). Pure, so the server renders the saved width and the page doesn't
 * jump; `SplitColumns` drags it and `settings.ts` parses it.
 */

/** Neither card gets narrower than about a third of the row, or wider than seven tenths. */
export const SPLIT_MIN = 35;
export const SPLIT_MAX = 70;
/** 1.3fr / 1fr: a little more room for tasks than the old 1.5fr / 1fr (60%). */
export const DEFAULT_SPLIT = 56;
/** Arrow keys move this much; Shift+arrow (or Page Up/Down) moves `SPLIT_BIG_STEP`. */
export const SPLIT_STEP = 2;
export const SPLIT_BIG_STEP = 10;

/** A whole percent inside the limits; anything that isn't a finite number gives the default. */
export function clampSplit(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SPLIT;
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(n)));
}

/**
 * A split from a query value or the cookie. Missing or unreadable keeps `fallback`; a number out of
 * range is clamped (a link with ?split=90 still means "wide calendar").
 */
export function parseSplit(value: unknown, fallback: number): number {
  const v = Array.isArray(value) ? value[0] : value;
  if (v === undefined || v === null || v === "") return fallback;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? clampSplit(n) : fallback;
}

/**
 * The split for a pointer at `x` over a row starting at `left`, `width` wide, with `gap` between the
 * cards. The handle sits in the middle of the gap, so the calendar ends half a gap before the pointer.
 */
export function splitAt(x: number, left: number, width: number, gap: number): number {
  const track = width - gap;
  if (track <= 0) return DEFAULT_SPLIT;
  return clampSplit(((x - left - gap / 2) / track) * 100);
}

/** The keyboard: arrows step, Shift/Page keys step bigger, Home/End jump to the limits. Null = not ours. */
export function splitForKey(current: number, key: string, shift = false): number | null {
  const step = shift ? SPLIT_BIG_STEP : SPLIT_STEP;
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return clampSplit(current - step);
    case "ArrowRight":
    case "ArrowUp":
      return clampSplit(current + step);
    case "PageDown":
      return clampSplit(current - SPLIT_BIG_STEP);
    case "PageUp":
      return clampSplit(current + SPLIT_BIG_STEP);
    case "Home":
      return SPLIT_MIN;
    case "End":
      return SPLIT_MAX;
    case "Enter":
      return DEFAULT_SPLIT;
    default:
      return null;
  }
}

/** The grid columns for a split, as `fr` so the gap comes out of both sides like before. */
export function splitColumns(split: number): string {
  const s = clampSplit(split);
  return `minmax(0, ${s}fr) minmax(0, ${100 - s}fr)`;
}
