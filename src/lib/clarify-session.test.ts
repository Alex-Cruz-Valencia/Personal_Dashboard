import { describe, expect, it } from "vitest";
import { addLater, dropLater, isLater, nextDay, readLater, sessionSummary } from "./clarify-session";

const TODAY = "2026-12-12";

describe("Later", () => {
  it("hides until tomorrow and comes back by itself", () => {
    const m = addLater({}, "t1", TODAY);
    expect(m).toEqual({ t1: "2026-12-13" });
    expect(isLater(m, "t1", TODAY)).toBe(true);
    expect(isLater(m, "t1", "2026-12-13")).toBe(false);
    expect(dropLater(m, "t1")).toEqual({});
  });
  it("reads only clean, future entries", () => {
    expect(readLater(JSON.stringify({ a: "2026-12-13", b: "2026-12-12", c: 5, d: "soon" }), TODAY)).toEqual({ a: "2026-12-13" });
    expect(readLater("not json", TODAY)).toEqual({});
    expect(readLater("[1]", TODAY)).toEqual({});
    expect(readLater(null, TODAY)).toEqual({});
  });
  it("rolls over months and years", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2027-02-28")).toBe("2027-03-01");
  });
  it("stays small", () => {
    let m = {};
    for (let i = 0; i < 205; i++) m = addLater(m, `id${i}`, TODAY);
    expect(Object.keys(m)).toHaveLength(200);
    expect(m).not.toHaveProperty("id0");
  });
});

describe("sessionSummary", () => {
  it("groups what items became, most first", () => {
    expect(sessionSummary(["Task added, email cleared", "", "Task added, email cleared", "Moved to Someday"])).toEqual([
      { text: "Task added, email cleared", count: 2 },
      { text: "Cleared", count: 1 },
      { text: "Moved to Someday", count: 1 },
    ]);
    expect(sessionSummary([])).toEqual([]);
  });
});
