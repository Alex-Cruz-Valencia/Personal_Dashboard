import { describe, expect, it } from "vitest";
import { planRescheduleAll, readOverdueOpen, reschedulable, rescheduleLabel, rescheduleText, splitOverdue, storedOverdueOpen } from "./overdue-group";

describe("splitOverdue", () => {
  const rows = [
    { name: "a", overdueDays: 0 },
    { name: "b", overdueDays: 2 },
    { name: "c" },
    { name: "d", overdueDays: 5 },
    { name: "e", overdueDays: 2 },
  ];

  it("pulls late rows out, oldest first, ties in card order", () => {
    const { overdue, today } = splitOverdue(rows);
    expect(overdue.map((r) => r.name)).toEqual(["d", "b", "e"]);
    expect(today.map((r) => r.name)).toEqual(["a", "c"]);
  });

  it("leaves a list with nothing late alone", () => {
    expect(splitOverdue([{ overdueDays: 0 }, {}]).overdue).toEqual([]);
    expect(splitOverdue([])).toEqual({ overdue: [], today: [] });
  });

  it("doesn't change the input", () => {
    const copy = rows.map((r) => ({ ...r }));
    splitOverdue(rows);
    expect(rows).toEqual(copy);
  });
});

describe("open state", () => {
  it("is open unless folded", () => {
    expect(readOverdueOpen(null)).toBe(true);
    expect(readOverdueOpen(undefined)).toBe(true);
    expect(readOverdueOpen("junk")).toBe(true);
    expect(readOverdueOpen("closed")).toBe(false);
  });

  it("round-trips", () => {
    expect(readOverdueOpen(storedOverdueOpen(false))).toBe(false);
    expect(readOverdueOpen(storedOverdueOpen(true))).toBe(true);
  });
});

describe("reschedule all", () => {
  it("only moves tasks with an id", () => {
    expect(reschedulable([{ id: "1" }, {}, { id: "" }, { id: "2" }]).map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("words the toast and a partial failure", () => {
    expect(rescheduleText(1, 1)).toEqual({ toast: "Moved 1 task to today", error: null });
    expect(rescheduleText(3, 3).toast).toBe("Moved 3 tasks to today");
    expect(rescheduleText(2, 4).error).toBe("Moved 2 of 4. The rest are still overdue.");
  });

  it("says how many were held back, and where the rest went", () => {
    expect(rescheduleText(3, 3, 2).toast).toBe("Moved 3 tasks to today · 2 held back to decide");
    expect(rescheduleText(1, 1, 1, "tomorrow").toast).toBe("Moved 1 task to tomorrow · 1 held back to decide");
    expect(rescheduleText(1, 2, 1).error).toBe("Moved 1 of 2. The rest are still overdue.");
  });

  it("holds stuck tasks back and moves the rest", () => {
    const late = [{ id: "a" }, { id: "b", deferrals: 3 }, { id: "c", deferrals: 2 }, {}, { id: "d", deferrals: 7 }];
    const { moves, held } = planRescheduleAll(late, "2026-12-16");
    expect(moves).toEqual([
      { id: "a", date: "2026-12-16" },
      { id: "c", date: "2026-12-16" },
    ]);
    expect(held.map((t) => t.id)).toEqual(["b", "d"]);
  });

  it("names the button by what it will move", () => {
    expect(rescheduleLabel(4, 0)).toBe("Reschedule all to today");
    expect(rescheduleLabel(2, 1)).toBe("Reschedule 2 to today");
    expect(rescheduleLabel(2, 0, "tomorrow")).toBe("Reschedule all to tomorrow");
  });
});
