import { describe, expect, it } from "vitest";
import { cleanHighlight, highlightChoices, MAX_CHOICES, MAX_HIGHLIGHT_NAME, nextDay, parseHighlightRequest, resolveHighlight, validHighlightDate } from "./highlight";
import type { Task, WeekTask } from "./types";

const task = (over: Partial<Task>): Task => ({ name: "Task", priority: 2, meta: "Work", due: "Today", dueHour: null, ...over });
const week = (over: Partial<WeekTask>): WeekTask => ({ name: "Later", priority: 2, dueHour: null, ...over });

describe("parseHighlightRequest", () => {
  it("sets with a date, task id and name", () => {
    expect(parseHighlightRequest({ date: "2026-12-16", taskId: "abc_1", name: "  Write the report " })).toEqual({
      date: "2026-12-16",
      highlight: { taskId: "abc_1", name: "Write the report" },
    });
  });
  it("clears with clear: true", () => {
    expect(parseHighlightRequest({ date: "2026-12-16", clear: true })).toEqual({ date: "2026-12-16", highlight: null });
  });
  it("refuses bad dates, ids and names", () => {
    expect(parseHighlightRequest({ date: "16/12/2026", taskId: "a", name: "x" })).toBeNull();
    expect(parseHighlightRequest({ date: "2026-13-45", taskId: "a", name: "x" })).toBeNull();
    expect(parseHighlightRequest({ date: "2026-12-16", taskId: "../x", name: "x" })).toBeNull();
    expect(parseHighlightRequest({ date: "2026-12-16", taskId: "a", name: "   " })).toBeNull();
    expect(parseHighlightRequest({ date: "2026-12-16", clear: "yes" })).toBeNull();
    expect(parseHighlightRequest(null)).toBeNull();
  });
});

describe("cleanHighlight", () => {
  it("folds control characters and caps the name", () => {
    expect(cleanHighlight({ taskId: "1", name: "a\nb\tc" })).toEqual({ taskId: "1", name: "a b c" });
    expect(cleanHighlight({ taskId: "1", name: "x".repeat(1000) })?.name).toHaveLength(MAX_HIGHLIGHT_NAME);
    expect(cleanHighlight("nope")).toBeNull();
  });
});

describe("dates", () => {
  it("knows a real date and the next one", () => {
    expect(validHighlightDate("2026-12-31")).toBe(true);
    expect(validHighlightDate(20261231)).toBe(false);
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });
});

describe("resolveHighlight", () => {
  it("uses the live task (and its current name) when it's on today's list", () => {
    const t = task({ id: "1", name: "Renamed" });
    expect(resolveHighlight({ taskId: "1", name: "Old" }, [t])).toEqual({ highlight: { taskId: "1", name: "Renamed" }, task: t });
  });
  it("keeps the stored name when the task left the list", () => {
    expect(resolveHighlight({ taskId: "9", name: "Gone" }, [task({ id: "1" })])).toEqual({ highlight: { taskId: "9", name: "Gone" }, task: null });
    expect(resolveHighlight(null, [])).toBeNull();
  });
});

describe("highlightChoices", () => {
  it("morning: today's tasks, ranked, ids only, capped", () => {
    const today = [
      task({ id: "a", name: "Low", todoistPriority: 4 }),
      task({ id: "b", name: "Late", overdueDays: 2 }),
      task({ name: "No id" }),
      ...Array.from({ length: 6 }, (_, i) => task({ id: `x${i}`, name: `X${i}` })),
    ];
    const c = highlightChoices("morning", { today, movedToTomorrow: [], tomorrow: null }, "2026-12-16", 9);
    expect(c[0]).toEqual({ id: "b", name: "Late" });
    expect(c).toHaveLength(MAX_CHOICES);
    expect(c.some((x) => x.name === "No id")).toBe(false);
  });
  it("night: what was just moved first, then tomorrow's by priority, each once", () => {
    const c = highlightChoices(
      "night",
      {
        today: [task({ id: "t", name: "Today only" })],
        movedToTomorrow: [task({ id: "m", name: "Moved" })],
        tomorrow: [week({ id: "n", name: "Normal", priority: 2 }), week({ id: "u", name: "Urgent", priority: 1 }), week({ id: "m", name: "Moved" })],
      },
      "2026-12-16",
      21,
    );
    expect(c.map((x) => x.id)).toEqual(["m", "u", "n"]);
  });
});
