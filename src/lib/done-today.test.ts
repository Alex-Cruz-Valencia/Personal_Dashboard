import { describe, expect, it } from "vitest";
import { doneTodayLabel, doneTodayShown, pickDoneToday, todayInReviewLine, type CompletedItem } from "./done-today";

const TZ = "America/New_York";

describe("pickDoneToday", () => {
  const items: CompletedItem[] = [
    { id: "a", content: "Morning one", completed_at: "2026-12-16T14:00:00Z" }, // 9am local
    { id: "b", content: "Late last night", completed_at: "2026-12-16T03:30:00Z" }, // 10:30pm on the 15th
    { id: "c", content: "Evening", completed_at: "2026-12-17T02:00:00Z" }, // 9pm on the 16th
    { id: "d", content: "Deleted", completed_at: "2026-12-16T15:00:00Z", is_deleted: true },
    { id: "e", content: "No time", completed_at: null },
    { id: "a", content: "Morning one", completed_at: "2026-12-16T13:00:00Z" }, // repeating, twice
  ];

  it("keeps the viewer's day only, newest first, one row a task", () => {
    const out = pickDoneToday(items, "2026-12-16", TZ);
    expect(out.map((d) => d.id)).toEqual(["c", "a"]);
    expect(out[0].at).toBe(21);
    expect(out[1].at).toBe(9);
  });

  it("is empty with nothing finished", () => {
    expect(pickDoneToday([], "2026-12-16", TZ)).toEqual([]);
  });
});

describe("wording", () => {
  it("says nothing for none", () => {
    expect(doneTodayLabel(0)).toBeNull();
    expect(doneTodayLabel(3)).toBe("3 done today");
  });

  it("shows the first few and counts the rest", () => {
    const done = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: `T${i}`, at: 9 }));
    const { shown, more } = doneTodayShown(done);
    expect(shown).toHaveLength(5);
    expect(more).toBe(2);
    expect(doneTodayShown(done.slice(0, 2)).more).toBe(0);
  });

  it("opens the night review without guilt", () => {
    expect(todayInReviewLine(1)).toBe("You finished one task today.");
    expect(todayInReviewLine(4)).toBe("You finished 4 tasks today.");
    expect(todayInReviewLine(0)).toMatch(/^Nothing checked off/);
  });
});
