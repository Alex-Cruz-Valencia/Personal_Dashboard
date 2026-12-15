import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";
import {
  DEFAULT_LAYOUT,
  WIDGETS,
  addWidget,
  addable,
  canResizeTo,
  canStep,
  cellsFromPx,
  firstFree,
  fits,
  moveTo,
  narrowSpan,
  overlaps,
  phoneWidth,
  widgetForm,
  parseLayout,
  readingOrder,
  removeWidget,
  resizeTo,
  restoreWidget,
  rowsUsed,
  sameLayout,
  sizeName,
  snap,
  startSize,
  step,
  type Placement,
  type WidgetData,
} from "./widgets";

const all: WidgetData = { calendar: true, tasks: true, week: true, messages: true, comms: true, weather: true };
const noOverlap = (l: Placement[]) => l.every((a, i) => l.every((b, j) => i === j || !overlaps(a, b)));

describe("widget sizes", () => {
  it("holds a size between the smallest useful one and the largest", () => {
    expect(snap("next", 1, 9)).toEqual({ w: 2, h: 4 });
    expect(snap("calendar", 2, 1)).toEqual({ w: 3, h: 2 });
    expect(snap("tasks", 1, 1)).toEqual({ w: 3, h: 2 });
    expect(snap("messages", 12, 1)).toEqual({ w: 12, h: 1 });
  });

  it("every named size is within its widget's limits and the grid", () => {
    for (const spec of Object.values(WIDGETS)) {
      expect(spec.max.w).toBeLessThanOrEqual(12);
      for (const p of spec.presets) expect(snap(spec.id, p.w, p.h)).toEqual({ w: p.w, h: p.h });
    }
  });

  it("names a size when it matches one", () => {
    expect(sizeName("weather", 2, 2)).toBe("Small");
    expect(sizeName("weather", 3, 2)).toBeNull();
    expect(startSize("messages")).toEqual({ w: 12, h: 1 });
  });

  it("pairs small widgets at phone width and reads top to bottom", () => {
    expect(narrowSpan(4)).toBe(1);
    expect(narrowSpan(5)).toBe(2);
    // Lists and the calendar never get half a phone.
    expect(narrowSpan(3, "tasks")).toBe(2);
    expect(narrowSpan(4, "calendar")).toBe(2);
    expect(narrowSpan(2, "weather")).toBe(1);
    expect(phoneWidth("tasks", 3)).toBe(4);
    expect(phoneWidth("next", 2)).toBe(2);
    expect(readingOrder([{ id: "week", x: 0, y: 3, w: 12, h: 3 }, { id: "next", x: 4, y: 0, w: 4, h: 2 }, { id: "focus", x: 0, y: 0, w: 4, h: 2 }]).map((p) => p.id)).toEqual(["focus", "next", "week"]);
  });

  it("turns pixels into whole cells", () => {
    expect(cellsFromPx(78, 60, 18)).toBe(1);
    expect(cellsFromPx(-150, 60, 18)).toBe(-2);
    expect(cellsFromPx(20, 60, 18)).toBe(0);
  });
});

describe("size forms", () => {
  const every = (id: "calendar" | "tasks" | "messages") => {
    const out: { w: number; h: number; form: string[] }[] = [];
    const { min, max } = WIDGETS[id];
    for (let w = min.w; w <= max.w; w++) for (let h = min.h; h <= max.h; h++) out.push({ w, h, form: widgetForm(id, w, h) });
    return out;
  };

  it("gives every allowed size of the big widgets a designed form", () => {
    for (const id of ["calendar", "tasks", "messages"] as const) {
      for (const s of every(id)) expect(s.form.length, `${id} ${s.w}×${s.h}`).toBeGreaterThan(0);
    }
  });

  it("calendar: a list when short or narrow, the hour grid otherwise, the coming days when wide", () => {
    expect(widgetForm("calendar", 3, 2)).toEqual(["agenda"]);
    expect(widgetForm("calendar", 3, 12)).toEqual(["agenda"]);
    expect(widgetForm("calendar", 7, 4)).toEqual(["agenda"]);
    expect(widgetForm("calendar", 12, 3)).toEqual(["agenda", "row"]);
    expect(widgetForm("calendar", 4, 5)).toEqual(["day"]);
    expect(widgetForm("calendar", 8, 8)).toEqual(["day"]);
    expect(widgetForm("calendar", 9, 5)).toEqual(["day", "ahead"]);
    // The hour grid never shows where it can't hold five rows and four columns.
    for (const s of every("calendar")) if (s.form.includes("day")) expect(s.w >= 4 && s.h >= 5).toBe(true);
  });

  it("tasks: short, narrow and wide combine; list otherwise", () => {
    expect(widgetForm("tasks", 3, 2)).toEqual(["short", "narrow"]);
    expect(widgetForm("tasks", 12, 3)).toEqual(["short", "wide"]);
    expect(widgetForm("tasks", 5, 8)).toEqual(["list"]);
    expect(widgetForm("tasks", 8, 6)).toEqual(["wide"]);
  });

  it("messages: strip at one row, full when roomy, compact between", () => {
    expect(widgetForm("messages", 12, 1)).toEqual(["strip"]);
    expect(widgetForm("messages", 4, 1)).toEqual(["strip", "narrow"]);
    expect(widgetForm("messages", 6, 6)).toEqual(["compact"]);
    expect(widgetForm("messages", 12, 4)).toEqual(["compact"]);
    expect(widgetForm("messages", 7, 5)).toEqual(["full"]);
  });

  it("small widgets have no forms", () => {
    expect(widgetForm("weather", 2, 2)).toEqual([]);
  });
});

describe("fixed positions", () => {
  it("the default layout doesn't overlap and fits the grid", () => {
    expect(noOverlap(DEFAULT_LAYOUT)).toBe(true);
    expect(DEFAULT_LAYOUT.every((p) => p.x + p.w <= 12)).toBe(true);
    expect(rowsUsed(DEFAULT_LAYOUT)).toBe(14);
  });

  it("moves only onto free cells and never pushes anything", () => {
    const l = DEFAULT_LAYOUT;
    expect(moveTo(l, "next", 4, 0)).toBe(l); // Focus is there
    expect(moveTo(l, "next", 10, 0)).toBe(l); // past the edge / onto Messages counts
    const down = moveTo(l, "week", 0, 20);
    expect(down.find((p) => p.id === "week")).toMatchObject({ x: 0, y: 20 });
    expect(down.filter((p) => p.id !== "week")).toEqual(l.filter((p) => p.id !== "week"));
  });

  it("resizes up to a neighbour, not through it", () => {
    const l = DEFAULT_LAYOUT;
    // Calendar is 7 wide at x 0 with Tasks at x 7: it can't widen.
    expect(resizeTo(l, "calendar", { w: 12, h: 8 })).toBe(l);
    // Shrinking leaves the gap; nothing moves into it.
    const thin = resizeTo(l, "calendar", { w: 5, h: 8 });
    expect(thin.find((p) => p.id === "calendar")?.w).toBe(5);
    expect(thin.find((p) => p.id === "tasks")?.x).toBe(7);
    // Then it can grow back, and stops at 7.
    expect(resizeTo(thin, "calendar", { w: 11, h: 8 }).find((p) => p.id === "calendar")?.w).toBe(7);
    expect(canStep(l, "calendar", "w", 1)).toBe(false);
    expect(canStep(l, "calendar", "w", -1)).toBe(true);
    expect(step(l, "calendar", "w", -1).find((p) => p.id === "calendar")?.w).toBe(6);
    expect(canResizeTo(l, "next", { w: 2, h: 2 })).toBe(true);
    expect(canResizeTo(l, "next", { w: 4, h: 4 })).toBe(false);
  });

  it("adds in the first free spot and restores where it was", () => {
    const l = removeWidget(DEFAULT_LAYOUT, "focus");
    expect(firstFree(l, 4, 2)).toEqual({ x: 4, y: 0 });
    expect(addWidget(l, "weather", { w: 2, h: 2 }).find((p) => p.id === "weather")).toMatchObject({ x: 4, y: 0, w: 2, h: 2 });
    expect(addWidget(DEFAULT_LAYOUT, "weather").find((p) => p.id === "weather")).toMatchObject({ y: 14 });
    expect(addWidget(DEFAULT_LAYOUT, "next")).toBe(DEFAULT_LAYOUT);
    const focus = DEFAULT_LAYOUT.find((p) => p.id === "focus")!;
    expect(restoreWidget(l, focus).find((p) => p.id === "focus")).toEqual(focus);
    // Its spot was taken meanwhile: the first free one instead.
    const taken = addWidget(l, "weather", { w: 4, h: 2 });
    const back = restoreWidget(taken, focus);
    expect(noOverlap(back)).toBe(true);
  });

  it("fits checks the grid's edges", () => {
    expect(fits([], { x: 9, y: 0, w: 4, h: 1 })).toBe(false);
    expect(fits([], { x: -1, y: 0, w: 2, h: 1 })).toBe(false);
  });

  it("offers only widgets whose data this load has and that aren't placed", () => {
    expect(addable(DEFAULT_LAYOUT, all)).toEqual(["weather"]);
    expect(addable([], { ...all, comms: false, week: false })).toEqual(["calendar", "tasks", "next", "focus", "inbox", "weather"]);
  });
});

describe("parseLayout", () => {
  it("drops unknown ids and repeats, holds sizes, keeps free positions", () => {
    const parsed = parseLayout([{ id: "next", x: 2, y: 1, w: 9, h: 2 }, { id: "nope" }, { id: "next" }, "x", null]);
    expect(parsed).toEqual([{ id: "next", x: 2, y: 1, w: 6, h: 2 }]);
  });

  it("places old order-only layouts and overlaps in the first free spot", () => {
    const parsed = parseLayout([{ id: "next", w: 4, h: 2 }, { id: "focus", w: 4, h: 2 }, { id: "inbox", x: 0, y: 0, w: 4, h: 2 }]);
    expect(parsed.map((p) => [p.id, p.x, p.y])).toEqual([["next", 0, 0], ["focus", 4, 0], ["inbox", 8, 0]]);
    expect(noOverlap(parsed)).toBe(true);
  });

  it("falls back when it isn't a list", () => {
    expect(parseLayout("x")).toBe(DEFAULT_LAYOUT);
    expect(parseLayout([])).toEqual([]);
  });

  it("compares layouts by place and size, not order", () => {
    expect(sameLayout(DEFAULT_LAYOUT, [...DEFAULT_LAYOUT].reverse())).toBe(true);
    expect(sameLayout(DEFAULT_LAYOUT, moveTo(DEFAULT_LAYOUT, "week", 0, 20))).toBe(false);
  });
});

describe("layout settings", () => {
  it("defaults to the classic layout", () => {
    expect(DEFAULT_SETTINGS.layout).toBe("classic");
    expect(parseSettings({}).widgets).toEqual(DEFAULT_LAYOUT);
  });

  it("reads ?layout= and the saved widgets from the cookie only", () => {
    const stored = readStoredSettings(JSON.stringify({ layout: "widgets", widgets: [{ id: "week", x: 0, y: 0, w: 8, h: 3 }] }));
    expect(stored).toEqual({ layout: "widgets", widgets: [{ id: "week", x: 0, y: 0, w: 8, h: 3 }] });
    expect(parseSettings({ layout: "classic" }, stored).layout).toBe("classic");
    expect(parseSettings({}, stored).widgets).toEqual([{ id: "week", x: 0, y: 0, w: 8, h: 3 }]);
  });
});
