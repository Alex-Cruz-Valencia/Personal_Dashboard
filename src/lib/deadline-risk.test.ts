import { describe, expect, it } from "vitest";
import { buildAttention } from "./attention";
import { addDays, daysBetween, deadlineRisk, freeMinutesByDay } from "./deadline-risk";
import type { AgendaEvent, Task, WeekDay } from "./types";

const TODAY = "2026-12-16";
const task = (name: string, extra: Partial<Task> = {}): Task => ({ id: name, name, priority: 2, meta: "", due: "", dueHour: null, ...extra });
const ev = (start: number, end: number): AgendaEvent => ({ name: "M", start, end, kind: "meeting", where: "" });
const day = (iso: string, events: AgendaEvent[] | null): WeekDay => ({
  iso, name: "", date: "", isToday: iso === TODAY, bookedHours: 0, eventCount: 0, tasksDue: 0, heavy: false, events, tasks: [],
});

describe("dates", () => {
  it("counts whole days across months", () => {
    expect(daysBetween("2026-12-30", "2027-01-01")).toBe(2);
    expect(daysBetween(TODAY, "2026-12-15")).toBe(-1);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("deadlineRisk: no date before it", () => {
  it("flags a close deadline with no due date", () => {
    const r = deadlineRisk([task("Essay", { deadline: "2026-12-17" })], { todayIso: TODAY });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ daysLeft: 1, why: "unplanned", reason: "deadline tomorrow, no date before it" });
  });

  it("flags a due date after the deadline", () => {
    const r = deadlineRisk([task("Essay", { deadline: "2026-12-17", dueDate: "2026-12-20" })], { todayIso: TODAY });
    expect(r[0].reason).toBe("deadline tomorrow, due after it");
  });

  it("leaves out deadlines further than 2 days, past ones, and overdue tasks", () => {
    expect(deadlineRisk([task("A", { deadline: "2026-12-19" })], { todayIso: TODAY })).toEqual([]);
    expect(deadlineRisk([task("A", { deadline: "2026-12-15" })], { todayIso: TODAY })).toEqual([]);
    expect(deadlineRisk([task("A", { deadline: "2026-12-16", overdueDays: 2 })], { todayIso: TODAY })).toEqual([]);
    expect(deadlineRisk([task("A")], { todayIso: TODAY })).toEqual([]);
  });

  it("is fine with a due date on or before the deadline when room isn't checked", () => {
    expect(deadlineRisk([task("A", { deadline: "2026-12-18", dueDate: "2026-12-17" })], { todayIso: TODAY })).toEqual([]);
  });

  it("counts a task once when it comes from two lists", () => {
    const t = task("A", { deadline: TODAY });
    expect(deadlineRisk([t, { ...t }], { todayIso: TODAY })).toHaveLength(1);
  });
});

describe("deadlineRisk: not enough room", () => {
  const free = (m: Record<string, number | null>) => (iso: string) => (iso in m ? m[iso] : null);

  it("flags work bigger than the free time before the deadline", () => {
    const r = deadlineRisk([task("Report", { deadline: TODAY, dueDate: TODAY, durationMinutes: 120 })], {
      todayIso: TODAY,
      free: free({ [TODAY]: 45 }),
    });
    expect(r[0]).toMatchObject({ why: "room", reason: "needs 2h, 45 min free before its deadline" });
  });

  it("adds up the free time of every day up to the deadline", () => {
    const t = task("Report", { deadline: "2026-12-17", dueDate: TODAY, durationMinutes: 120 });
    expect(deadlineRisk([t], { todayIso: TODAY, free: free({ [TODAY]: 60, "2026-12-17": 60 }) })).toEqual([]);
    expect(deadlineRisk([t], { todayIso: TODAY, free: free({ [TODAY]: 60, "2026-12-17": 30 }) })).toHaveLength(1);
  });

  it("assumes 30 minutes when no duration is set", () => {
    const t = task("Quick", { deadline: TODAY, dueDate: TODAY });
    expect(deadlineRisk([t], { todayIso: TODAY, free: free({ [TODAY]: 0 }) })[0].reason).toBe("needs 30 min, no free time before its deadline");
    expect(deadlineRisk([t], { todayIso: TODAY, free: free({ [TODAY]: 30 }) })).toEqual([]);
  });

  it("doesn't guess when a day's calendar is unknown", () => {
    const t = task("Report", { deadline: "2026-12-17", dueDate: TODAY, durationMinutes: 600 });
    expect(deadlineRisk([t], { todayIso: TODAY, free: free({ [TODAY]: 0 }) })).toEqual([]);
  });

  it("puts the soonest first, unplanned before short on room", () => {
    const r = deadlineRisk(
      [
        task("Later", { deadline: "2026-12-18" }),
        task("Room", { deadline: TODAY, dueDate: TODAY, durationMinutes: 90 }),
        task("Plan", { deadline: TODAY }),
      ],
      { todayIso: TODAY, free: free({ [TODAY]: 0 }) },
    );
    expect(r.map((x) => x.task.name)).toEqual(["Plan", "Room", "Later"]);
  });
});

describe("freeMinutesByDay", () => {
  it("counts today from now to wind-down, later days from the day's start", () => {
    const f = freeMinutesByDay({
      todayIso: TODAY,
      nowHour: 18,
      agenda: [ev(19, 20)],
      week: [day("2026-12-17", [ev(9, 12)]), day("2026-12-18", null)],
      dayStart: 8,
      windDown: 21,
    });
    expect(f(TODAY)).toBe(120);
    expect(f("2026-12-17")).toBe(600);
    expect(f("2026-12-18")).toBeNull();
    expect(f("2026-12-25")).toBeNull();
  });

  it("is zero after wind-down", () => {
    const f = freeMinutesByDay({ todayIso: TODAY, nowHour: 22, agenda: [], week: null, dayStart: 8, windDown: 21 });
    expect(f(TODAY)).toBe(0);
  });
});

describe("at risk in the attention list", () => {
  it("rolls up after overdue", () => {
    const risks = deadlineRisk([task("Essay", { deadline: "2026-12-17" })], { todayIso: TODAY });
    const items = buildAttention({
      agenda: [],
      tasks: [task("Old", { overdueDays: 3 })],
      replies: [],
      nowHour: 9,
      atRisk: risks,
    });
    expect(items.map((i) => i.kind)).toEqual(["overdue", "risk"]);
    expect(items[1]).toMatchObject({ count: 1, title: "1 deadline at risk", taskIds: ["Essay"] });
  });
});
