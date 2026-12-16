import { describe, expect, it } from "vitest";
import {
  applyMove,
  attachDeferrals,
  isStuck,
  KEEP_DAYS,
  MAX_TRACKED,
  movedLabel,
  moveStep,
  parseDeferrals,
  pruneDeferrals,
  recordMove,
  somedayChange,
  somedayTarget,
  splitStuck,
  type Deferrals,
} from "./deferrals";
import type { Task } from "./types";

const TODAY = "2026-12-16";
const task = (over: Partial<Task> = {}): Task => ({ id: "a1", name: "Write report", priority: 2, meta: "", due: "", dueHour: null, ...over });

describe("moveStep", () => {
  it("counts a later day, takes one back for an earlier day", () => {
    expect(moveStep("2026-12-15", "2026-12-16")).toBe(1);
    expect(moveStep("2026-12-17", "2026-12-16")).toBe(-1);
  });
  it("ignores the same day, giving a date and clearing one", () => {
    expect(moveStep("2026-12-16", "2026-12-16")).toBe(0);
    expect(moveStep(null, "2026-12-16")).toBe(0);
    expect(moveStep("2026-12-16", null)).toBe(0);
    expect(moveStep("garbage", "2026-12-16")).toBe(0);
  });
  it("reads only the day of a timed due", () => {
    expect(moveStep("2026-12-15T09:00:00", "2026-12-16")).toBe(1);
  });
});

describe("recordMove", () => {
  it("adds up moves and stamps the day", () => {
    let d = recordMove(undefined, "2026-12-14", "2026-12-15", "2026-12-14");
    d = recordMove(d ?? undefined, "2026-12-15", "2026-12-16", TODAY);
    expect(d).toEqual({ n: 2, at: TODAY });
  });
  it("an undo takes the move back, and zero is forgotten", () => {
    const d = recordMove(undefined, "2026-12-16", "2026-12-17", TODAY);
    expect(recordMove(d ?? undefined, "2026-12-17", "2026-12-16", TODAY)).toBeNull();
  });
  it("never goes below zero", () => {
    expect(recordMove(undefined, "2026-12-17", "2026-12-16", TODAY)).toBeNull();
  });
  it("leaves the entry alone for moves that aren't postponements", () => {
    const d = { n: 2, at: "2026-12-10" };
    expect(recordMove(d, "2026-12-16", null, TODAY)).toBe(d);
  });
});

describe("applyMove / pruneDeferrals", () => {
  it("applies one move to the map", () => {
    const map = applyMove({}, "a1", "2026-12-15", "2026-12-16", TODAY);
    expect(map).toEqual({ a1: { n: 1, at: TODAY } });
    expect(applyMove(map, "a1", "2026-12-16", "2026-12-15", TODAY)).toEqual({});
  });
  it("forgets counts untouched for too long", () => {
    const old = new Date(Date.parse(`${TODAY}T00:00:00Z`) - (KEEP_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
    expect(pruneDeferrals({ a: { n: 3, at: old }, b: { n: 1, at: TODAY } }, TODAY)).toEqual({ b: { n: 1, at: TODAY } });
  });
  it("keeps the most recently moved when there are too many", () => {
    const map: Deferrals = {};
    for (let i = 0; i < MAX_TRACKED + 5; i++) map[`t${i}`] = { n: 1, at: i < 5 ? "2026-11-01" : TODAY };
    const kept = pruneDeferrals(map, TODAY);
    expect(Object.keys(kept)).toHaveLength(MAX_TRACKED);
    expect(kept.t0).toBeUndefined();
  });
});

describe("parseDeferrals", () => {
  it("takes objects and JSON strings, drops anything odd", () => {
    expect(
      parseDeferrals({
        a1: { n: 3, at: TODAY },
        b2: JSON.stringify({ n: 1, at: TODAY }),
        "bad id!": { n: 1, at: TODAY },
        c3: { n: -1, at: TODAY },
        d4: { n: 1.5, at: TODAY },
        e5: { n: 1, at: "yesterday" },
        f6: "{not json",
      }),
    ).toEqual({ a1: { n: 3, at: TODAY }, b2: { n: 1, at: TODAY } });
    expect(parseDeferrals(null)).toEqual({});
    expect(parseDeferrals([1, 2])).toEqual({});
  });
});

describe("attachDeferrals / isStuck / splitStuck", () => {
  it("puts counts on matching tasks only", () => {
    const out = attachDeferrals([task(), task({ id: "b2" }), task({ id: undefined })], { a1: { n: 3, at: TODAY } });
    expect(out.map((t) => t.deferrals)).toEqual([3, undefined, undefined]);
  });
  it("calls three moves stuck", () => {
    expect(isStuck(undefined)).toBe(false);
    expect(isStuck(2)).toBe(false);
    expect(isStuck(3)).toBe(true);
    expect(movedLabel(3)).toBe("moved 3×");
  });
  it("holds stuck tasks back from the bulk move", () => {
    const { movable, held } = splitStuck([task(), task({ id: "b2", deferrals: 4 }), task({ id: "c3", deferrals: 1 })]);
    expect(movable.map((t) => t.id)).toEqual(["a1", "c3"]);
    expect(held.map((t) => t.id)).toEqual(["b2"]);
  });
});

describe("someday", () => {
  it("prefers a Someday project, then a label, then no date", () => {
    expect(somedayTarget([{ id: "p9", name: " Someday " }], ["someday"])).toEqual({ kind: "project", id: "p9" });
    expect(somedayTarget([{ id: "p1", name: "Work" }], ["Someday"])).toEqual({ kind: "label", name: "Someday" });
    expect(somedayTarget([], [])).toEqual({ kind: "none" });
  });
  it("moves to the project without a date, and undo puts both back", () => {
    const t = task({ projectId: "p1", dueDate: "2026-12-16" });
    const c = somedayChange(t, { kind: "project", id: "p9" });
    expect(c.patch).toEqual({ projectId: "p9", date: null });
    expect(c.undo).toEqual({ projectId: "p1", date: "2026-12-16" });
  });
  it("adds the label once, and undo restores the labels", () => {
    const t = task({ labels: ["home"], dueDate: "2026-12-16" });
    const c = somedayChange(t, { kind: "label", name: "someday" });
    expect(c.patch).toEqual({ labels: ["home", "someday"], date: null });
    expect(c.undo).toEqual({ labels: ["home"], date: "2026-12-16" });
    expect(somedayChange({ ...t, labels: ["someday"] }, { kind: "label", name: "someday" }).patch.labels).toEqual(["someday"]);
  });
  it("just clears the date with nowhere to put it, keeping a timed due for undo", () => {
    const c = somedayChange(task({ dueDate: "2026-12-16", dueHour: 9.5 }), { kind: "none" });
    expect(c.patch).toEqual({ date: null });
    expect(c.undo).toEqual({ due: "2026-12-16 09:30" });
  });
});
