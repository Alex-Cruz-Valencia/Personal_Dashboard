/**
 * Widgets layout (prototype, `?layout=widgets`): the area under the top card becomes a 12-column
 * grid of cards, like phone home-screen widgets. Every widget names its smallest useful size and its
 * largest (in grid columns and rows) plus a few named sizes, so it can be made wider or taller only
 * as far as its content still works. The arrangement is an ordered list of placements, saved
 * in the `dashboard_prefs` cookie, so the server renders it and the page doesn't jump. Pure.
 */

export const WIDGET_IDS = ["messages", "calendar", "tasks", "week", "next", "focus", "inbox", "weather"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

/** The grid is this many columns wide on wide screens; narrow screens stack every widget. */
export const GRID_COLUMNS = 12;

/** A named size, like the phone's Small / Medium / Large. */
export interface Preset {
  name: string;
  w: number;
  h: number;
}

export interface WidgetSpec {
  id: WidgetId;
  name: string;
  /** What it shows, for the gallery. */
  blurb: string;
  /**
   * The smallest it can be and still be useful (Android's minResizeWidth/Height), and the largest.
   * Any whole size in between is allowed; the content adapts.
   */
  min: { w: number; h: number };
  max: { w: number; h: number };
  /** Named sizes offered in the size menu and the gallery; the first is where a new one starts. */
  presets: Preset[];
  /** Which data it needs; without it the widget isn't offered. */
  needs: "calendar" | "tasks" | "week" | "messages" | "comms" | "weather";
}

/** Phone sizes for the small widgets: Small is about square, Medium twice as wide, Large twice as tall again. */
const GLANCE: Preset[] = [
  { name: "Small", w: 2, h: 2 },
  { name: "Medium", w: 4, h: 2 },
  { name: "Large", w: 4, h: 4 },
];

export const WIDGETS: Record<WidgetId, WidgetSpec> = {
  messages: {
    id: "messages",
    name: "Messages",
    blurb: "Slack, work, school and personal mail, with replies and actions",
    // One row is the old strip (the channel tabs); from three rows the messages themselves show.
    min: { w: 4, h: 1 },
    max: { w: 12, h: 12 },
    presets: [
      { name: "Strip", w: 12, h: 1 },
      { name: "Card", w: 6, h: 6 },
      { name: "Wide", w: 12, h: 4 },
    ],
    // The Messages card (Slack and the Composio inboxes); without it the strip above is the old one.
    needs: "comms",
  },
  calendar: {
    id: "calendar",
    name: "Today's calendar",
    blurb: "The day view, or what's left as a list when it's small",
    // Short or narrow, it's a list of what's left (`widgetForm` "agenda"); the hour grid needs four
    // columns and five rows; nine columns add the coming days beside it. One row has no room for an event.
    min: { w: 3, h: 2 },
    max: { w: 12, h: 12 },
    presets: [
      { name: "Standard", w: 7, h: 8 },
      { name: "Narrow", w: 4, h: 8 },
      { name: "Wide", w: 12, h: 6 },
      { name: "Agenda", w: 4, h: 4 },
    ],
    needs: "calendar",
  },
  tasks: {
    id: "tasks",
    name: "Tasks",
    blurb: "Today's Todoist list",
    // Two rows hold the heading and two one-line tasks; under three columns a task name is a word.
    min: { w: 3, h: 2 },
    max: { w: 12, h: 12 },
    presets: [
      { name: "Standard", w: 5, h: 8 },
      { name: "Compact", w: 4, h: 5 },
      { name: "Wide", w: 8, h: 6 },
    ],
    needs: "tasks",
  },
  week: {
    id: "week",
    name: "Week ahead",
    blurb: "Booked hours and tasks for seven days",
    // Seven day columns need about half the row; three rows fit the heading and a day's lines.
    min: { w: 6, h: 3 },
    max: { w: 12, h: 6 },
    presets: [
      { name: "Wide", w: 12, h: 3 },
      { name: "Half", w: 6, h: 3 },
    ],
    needs: "week",
  },
  next: {
    id: "next",
    name: "Next up",
    blurb: "What's on now or next, and how soon",
    min: { w: 2, h: 2 },
    max: { w: 6, h: 4 },
    presets: [GLANCE[1], GLANCE[0], GLANCE[2]],
    needs: "calendar",
  },
  focus: {
    id: "focus",
    name: "Focus",
    blurb: "The task to do next, ranked like Claude's get_focus",
    min: { w: 2, h: 2 },
    max: { w: 6, h: 6 },
    presets: [GLANCE[1], GLANCE[0], GLANCE[2]],
    needs: "tasks",
  },
  inbox: {
    id: "inbox",
    name: "Message counts",
    blurb: "How many are waiting from each channel, at a glance",
    min: { w: 2, h: 2 },
    max: { w: 6, h: 4 },
    presets: [GLANCE[1], GLANCE[0], GLANCE[2]],
    needs: "messages",
  },
  weather: {
    id: "weather",
    name: "Weather",
    blurb: "Now, the high and low, and rain",
    min: { w: 2, h: 2 },
    max: { w: 4, h: 4 },
    presets: GLANCE,
    needs: "weather",
  },
};

/**
 * Which design a widget uses at a size, as tokens for `data-form` (CSS matches `[data-form~=…]`) and
 * for components that switch markup. Every size between min and max maps to one of these, so each has
 * a designed look rather than a squeezed one.
 * - calendar: "agenda" (under 5 rows or under 4 columns: a list of what's left, with free time;
 *   plus "row" when 8+ columns but at most 3 rows, laid out side by side), else "day" (the hour grid),
 *   plus "ahead" from 9 columns (the coming days beside it).
 * - tasks: "short" (at most 3 rows: one-line rows, add in the heading), "narrow" (3 columns: no
 *   project line), "wide" (8+ columns: project on the same line); "list" when none apply.
 * - messages: "strip" (one row: just the channel tabs), "full" (7+ columns and 5+ rows: rows with
 *   their text and actions), else "compact" (one-line rows, actions when a row is opened); plus
 *   "narrow" under 6 columns.
 */
export function widgetForm(id: WidgetId, w: number, h: number): string[] {
  switch (id) {
    case "calendar":
      if (h <= 4 || w <= 3) return w >= 8 && h <= 3 ? ["agenda", "row"] : ["agenda"];
      return w >= 9 ? ["day", "ahead"] : ["day"];
    case "tasks": {
      const f = [h <= 3 ? "short" : null, w <= 3 ? "narrow" : null, w >= 8 ? "wide" : null].filter((x): x is string => !!x);
      return f.length ? f : ["list"];
    }
    case "messages": {
      const main = h === 1 ? "strip" : w >= 7 && h >= 5 ? "full" : "compact";
      return w <= 5 ? [main, "narrow"] : [main];
    }
    default:
      return [];
  }
}

/** Phone width stacks widgets one or two to a row; a full phone row is about four desktop columns. */
export function phoneWidth(id: WidgetId, w: number): number {
  return narrowSpan(w, id) === 1 ? 2 : 4;
}

/** Where a new widget starts: its first named size. */
export function startSize(id: WidgetId): { w: number; h: number } {
  const p = WIDGETS[id].presets[0];
  return { w: p.w, h: p.h };
}

/** The named size this matches, or null for an in-between one. */
export function sizeName(id: WidgetId, w: number, h: number): string | null {
  return WIDGETS[id].presets.find((p) => p.w === w && p.h === h)?.name ?? null;
}

export interface Placement {
  id: WidgetId;
  /** Top-left cell: column 0–11, row from 0. Widgets stay where they're put; nothing reflows. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What this load can show; a widget whose data is off or not set up isn't offered or drawn. */
export type WidgetData = Record<WidgetSpec["needs"], boolean>;

export function isAvailable(id: WidgetId, have: WidgetData): boolean {
  return have[WIDGETS[id].needs];
}

/** The starting arrangement: three glance widgets, Messages, then the classic calendar + tasks and the week. */
export const DEFAULT_LAYOUT: Placement[] = [
  { id: "next", x: 0, y: 0, w: 4, h: 2 },
  { id: "focus", x: 4, y: 0, w: 4, h: 2 },
  { id: "inbox", x: 8, y: 0, w: 4, h: 2 },
  { id: "messages", x: 0, y: 2, w: 12, h: 1 },
  { id: "calendar", x: 0, y: 3, w: 7, h: 8 },
  { id: "tasks", x: 7, y: 3, w: 5, h: 8 },
  { id: "week", x: 0, y: 11, w: 12, h: 3 },
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

/** A size held between the widget's smallest useful size and its largest. */
export function snap(id: WidgetId, w: number, h: number): { w: number; h: number } {
  const { min, max } = WIDGETS[id];
  return { w: clamp(w, min.w, max.w), h: clamp(h, min.h, max.h) };
}

type Box = Pick<Placement, "x" | "y" | "w" | "h">;

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Inside the grid and clear of every other widget (`skip` is the one being moved or resized). */
export function fits(layout: Placement[], box: Box, skip?: WidgetId): boolean {
  if (box.x < 0 || box.y < 0 || box.x + box.w > GRID_COLUMNS) return false;
  return layout.every((p) => p.id === skip || !overlaps(p, box));
}

/** The first free spot for a widget of this size, reading the grid like a page: top row first, left to right. */
export function firstFree(layout: Placement[], w: number, h: number): { x: number; y: number } {
  const bottom = layout.reduce((n, p) => Math.max(n, p.y + p.h), 0);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= GRID_COLUMNS; x++) if (fits(layout, { x, y, w, h })) return { x, y };
  }
  return { x: 0, y: bottom };
}

/** Rows the layout uses. */
export function rowsUsed(layout: Placement[]): number {
  return layout.reduce((n, p) => Math.max(n, p.y + p.h), 0);
}

/** Move to a cell if it's free; otherwise nothing changes (no other widget is pushed). */
export function moveTo(layout: Placement[], id: WidgetId, x: number, y: number): Placement[] {
  const p = layout.find((q) => q.id === id);
  if (!p || (p.x === x && p.y === y)) return layout;
  if (!fits(layout, { x, y, w: p.w, h: p.h }, id)) return layout;
  return layout.map((q) => (q.id === id ? { ...q, x, y } : q));
}

/**
 * Resize toward `size`, kept between the widget's limits, and growing only as far as there's room:
 * it stops at a neighbour or the grid's edge instead of pushing anything.
 */
export function resizeTo(layout: Placement[], id: WidgetId, size: { w: number; h: number }): Placement[] {
  const p = layout.find((q) => q.id === id);
  if (!p) return layout;
  const want = snap(id, size.w, size.h);
  let { w, h } = p;
  // Width then height, one cell at a time, so it stops exactly at whatever is in the way.
  while (w !== want.w) {
    const next = w + Math.sign(want.w - w);
    if (!fits(layout, { x: p.x, y: p.y, w: next, h }, id)) break;
    w = next;
  }
  while (h !== want.h) {
    const next = h + Math.sign(want.h - h);
    if (!fits(layout, { x: p.x, y: p.y, w, h: next }, id)) break;
    h = next;
  }
  if (w === p.w && h === p.h) return layout;
  return layout.map((q) => (q.id === id ? { ...q, w, h } : q));
}

/** One column or row bigger (`dir` 1) or smaller (-1), if the limits and the neighbours allow. */
export function step(layout: Placement[], id: WidgetId, axis: "w" | "h", dir: 1 | -1): Placement[] {
  const p = layout.find((q) => q.id === id);
  if (!p) return layout;
  return resizeTo(layout, id, { w: p.w + (axis === "w" ? dir : 0), h: p.h + (axis === "h" ? dir : 0) });
}

export function canStep(layout: Placement[], id: WidgetId, axis: "w" | "h", dir: 1 | -1): boolean {
  return step(layout, id, axis, dir) !== layout;
}

/** A named size, if there's room for it where the widget sits. */
export function canResizeTo(layout: Placement[], id: WidgetId, size: { w: number; h: number }): boolean {
  const p = layout.find((q) => q.id === id);
  return !!p && fits(layout, { x: p.x, y: p.y, ...snap(id, size.w, size.h) }, id);
}

/**
 * Its span on a phone-width screen, which has two columns like a phone's widget grid: widgets up to
 * four columns wide sit two to a row (a phone's Small), anything wider takes the row.
 */
export function narrowSpan(w: number, id?: WidgetId): 1 | 2 {
  // Half a phone is ~140px: room for a glance, not for a list or a calendar, so those always span.
  if (id && WIDGETS[id].min.w >= 3) return 2;
  return w <= 4 ? 1 : 2;
}

/** Reading order (top to bottom, then left to right), for phone-width screens and screen readers. */
export function readingOrder(layout: Placement[]): Placement[] {
  return [...layout].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function removeWidget(layout: Placement[], id: WidgetId): Placement[] {
  return layout.filter((p) => p.id !== id);
}

/** Add in the first free spot that fits it; a widget already on the grid isn't added twice. */
export function addWidget(layout: Placement[], id: WidgetId, size = startSize(id)): Placement[] {
  if (layout.some((p) => p.id === id)) return layout;
  const s = snap(id, size.w, size.h);
  return [...layout, { id, ...firstFree(layout, s.w, s.h), ...s }];
}

/** Put a removed widget back where it was if that's still free, else in the first free spot (for undo). */
export function restoreWidget(layout: Placement[], p: Placement): Placement[] {
  if (layout.some((q) => q.id === p.id)) return layout;
  if (fits(layout, p)) return [...layout, p];
  return addWidget(layout, p.id, p);
}

/** Widgets this load could show that aren't on the grid yet, for the gallery. */
export function addable(layout: Placement[], have: WidgetData): WidgetId[] {
  return WIDGET_IDS.filter((id) => isAvailable(id, have) && !layout.some((p) => p.id === id));
}

/**
 * A layout from the cookie. Unknown ids, repeats and malformed entries drop; sizes are held to each
 * widget's limits. An entry with no position, or one that would overlap, goes to the first free spot
 * (older saved layouts were a plain order). Anything unreadable (or not saved yet) gives `fallback`.
 */
export function parseLayout(raw: unknown, fallback: Placement[] = DEFAULT_LAYOUT): Placement[] {
  if (!Array.isArray(raw)) return fallback;
  const out: Placement[] = [];
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  for (const item of raw.slice(0, WIDGET_IDS.length * 2)) {
    if (!item || typeof item !== "object") continue;
    const { id, x, y, w, h } = item as Record<string, unknown>;
    if (typeof id !== "string" || !(WIDGET_IDS as readonly string[]).includes(id)) continue;
    if (out.some((p) => p.id === id)) continue;
    const wid = id as WidgetId;
    const start = startSize(wid);
    const size = snap(wid, num(w) ?? start.w, num(h) ?? start.h);
    const px = num(x);
    const py = num(y);
    const at = px !== null && py !== null && fits(out, { x: px, y: py, ...size }) ? { x: px, y: py } : firstFree(out, size.w, size.h);
    out.push({ id: wid, ...at, ...size });
  }
  return out;
}

/** Same widgets in the same places and sizes. */
export function sameLayout(a: Placement[], b: Placement[]): boolean {
  return a.length === b.length && a.every((p) => b.some((q) => q.id === p.id && q.x === p.x && q.y === p.y && q.w === p.w && q.h === p.h));
}

/** Whole cells from a distance in pixels (each cell is a track plus its gap). */
export function cellsFromPx(px: number, trackPx: number, gapPx: number): number {
  return Math.round(px / (trackPx + gapPx));
}
