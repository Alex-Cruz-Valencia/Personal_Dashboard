/**
 * How an event's text fits its block: short blocks get smaller type on one line, tall ones let
 * the name wrap. Pure; the sizes themselves are CSS (`data-fit`, "EVENT TEXT FIT" in globals.css).
 */

export type Fit = "tiny" | "small" | "line" | "full";

/** Pixel measures of a grid's normal text: the day view, and the denser week columns. */
const GRIDS = {
  day: { min: 13, twoLine: 40, where: 60, pad: 6, title: 16.5, sub: 15 },
  week: { min: 12, twoLine: 34, where: Infinity, pad: 6, title: 15, sub: 14 },
} as const;
/** Under these, normal type no longer fits on one line, then small type doesn't either. */
const SMALL_PX = 26;
const TINY_PX = 18;
const MAX_TITLE_LINES = 4;

export interface EventFit {
  fit: Fit;
  /** The time gets a line of its own; otherwise it follows the name. */
  timeLine: boolean;
  whereLine: boolean;
  /** Lines the name may wrap onto. */
  titleLines: number;
}

/** A block's height for its slot: a hairline short of the next event, but never too thin to read. */
export function blockHeight(slotPx: number, grid: keyof typeof GRIDS): number {
  return Math.max(GRIDS[grid].min, slotPx - 2);
}

export function eventFit(h: number, grid: keyof typeof GRIDS, hasWhere = false): EventFit {
  const g = GRIDS[grid];
  if (h < g.twoLine) {
    // The week's type is already small, so it only needs the tiny step.
    const fit = h < TINY_PX ? "tiny" : h < SMALL_PX && grid === "day" ? "small" : "line";
    return { fit, timeLine: false, whereLine: false, titleLines: 1 };
  }
  const whereLine = hasWhere && h >= g.where;
  const room = h - g.pad - g.sub * (whereLine ? 2 : 1);
  return { fit: "full", timeLine: true, whereLine, titleLines: Math.min(MAX_TITLE_LINES, Math.max(1, Math.floor(room / g.title))) };
}
