import { describe, expect, it } from "vitest";
import { readOverdueOpen, reschedulable, rescheduleText, splitOverdue, storedOverdueOpen } from "./overdue-group";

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
});
