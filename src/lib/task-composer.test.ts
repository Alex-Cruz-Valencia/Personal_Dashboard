import { describe, expect, it } from "vitest";
import {
  addMonths,
  dateChip,
  dateTone,
  deadlineChip,
  deadlineShortcuts,
  dueDay,
  dueTime,
  monthGrid,
  repeatOptions,
  shiftMonth,
} from "./task-composer";

const today = "2026-12-11"; // a Friday

describe("task composer dates", () => {
  it("reads the day and time of a due", () => {
    expect(dueDay("2026-12-12 15:30")).toBe("2026-12-12");
    expect(dueTime("2026-12-12 15:30")).toBe("15:30");
    expect(dueDay("every mon")).toBeNull();
    expect(dueTime("2026-12-12")).toBe("");
  });

  it("colors dates by how near they are", () => {
    expect(dateTone("2026-12-10", today)).toBe("late");
    expect(dateTone(today, today)).toBe("today");
    expect(dateTone("2026-12-12", today)).toBe("tomorrow");
    expect(dateTone("2026-12-16", today)).toBe("week");
    expect(dateTone("2027-01-20", today)).toBe("later");
  });

  it("writes the date chip like Todoist", () => {
    expect(dateChip(today, today)).toBe("Today");
    expect(dateChip("2026-12-12 15:00", today)).toBe("Tomorrow 3pm");
    expect(dateChip("2026-12-14 09:30", today)).toBe("Monday 9:30am");
    expect(dateChip("2026-12-25", today)).toBe("Dec 25");
    expect(dateChip("2027-01-20", today)).toBe("Jan 20, 2027");
    expect(dateChip("every mon", today)).toBe("every mon");
  });

  it("counts the deadline", () => {
    expect(deadlineChip("2026-12-15", today)).toBe("In 4 days");
    expect(deadlineChip(today, today)).toBe("Today");
    expect(deadlineChip("2026-12-08", today)).toBe("3 days ago");
    expect(deadlineChip("2027-02-01", today)).toBe("Feb 1, 2027");
  });

  it("measures deadline shortcuts from the task's date", () => {
    expect(deadlineShortcuts("2027-01-20", today).map((d) => d.date)).toEqual(["2027-01-23", "2027-01-27", "2027-02-20"]);
    expect(deadlineShortcuts("", today)[0]).toEqual({ label: "Today", date: today });
  });

  it("keeps month arithmetic inside the month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });

  it("lays a month out in weeks from Sunday", () => {
    const g = monthGrid("2026-12"); // Dec 1, 2026 is a Tuesday
    expect(g[0].slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });

  it("offers repeats as Todoist due strings", () => {
    const r = repeatOptions("2026-12-14 09:00", today);
    expect(r[1]).toEqual({ label: "Every week on Monday", due: "every monday at 09:00" });
    expect(r[3].label).toBe("Every month on the 14th");
  });
});
