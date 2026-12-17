import { describe, expect, it } from "vitest";
import { capacityLine, hoursLabel } from "./capacity";
import type { AgendaEvent, Task } from "./types";

const task = (name: string, extra: Partial<Task> = {}): Task => ({ id: name, name, priority: 2, meta: "", due: "", dueHour: null, ...extra });
const ev = (start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name: "M", start, end, kind: "meeting", where: "", ...extra });

describe("hoursLabel", () => {
  it("rounds to five minutes and drops empty parts", () => {
    expect(hoursLabel(0)).toBe("0m");
    expect(hoursLabel(43)).toBe("45m");
    expect(hoursLabel(180)).toBe("3h");
    expect(hoursLabel(152)).toBe("2h 30m");
  });
});

describe("capacityLine", () => {
  it("compares free time before wind-down with today's tasks", () => {
    // 9:00 → 21:00 with a 2h meeting = 10h free; 60 + 30 + 30 planned, two of them guessed.
    const c = capacityLine([ev(10, 12)], [task("a", { durationMinutes: 60 }), task("b"), task("c")], 9, 21)!;
    expect(c.freeMinutes).toBe(600);
    expect(c.plannedMinutes).toBe(120);
    expect(c.unestimated).toBe(2);
    expect(c.text).toBe("10h free before wind-down · ~2h planned, 2 without a duration");
    expect(c.title).toMatch(/30 min/);
  });

  it("drops the ~ when every task has a duration", () => {
    const c = capacityLine([], [task("a", { durationMinutes: 90 })], 18, 21)!;
    expect(c.text).toBe("3h free before wind-down · 1h 30m planned");
  });

  it("shows only the free time with no tasks", () => {
    expect(capacityLine([ev(15, 16)], [], 14, 18)!.text).toBe("3h free before wind-down");
  });

  it("works with no calendar events at all", () => {
    const c = capacityLine([], [task("a")], 20.5, 21)!;
    expect(c.freeMinutes).toBe(30);
    expect(c.text).toBe("30m free before wind-down · ~30m planned, 1 without a duration");
  });

  it("is gone from wind-down on", () => {
    expect(capacityLine([], [task("a")], 21, 21)).toBeNull();
    expect(capacityLine([], [task("a")], 22.5, 21)).toBeNull();
  });

  it("says so when the calendar is full until wind-down", () => {
    expect(capacityLine([ev(8, 17)], [task("a", { durationMinutes: 15 })], 9, 17)!.text).toBe("No free time before wind-down · 15m planned");
  });

  it("counts free events, unanswered invites and all-day events as open time", () => {
    const agenda = [ev(10, 11, { free: true }), ev(12, 13, { response: "needsAction" }), ev(0, 24)];
    expect(capacityLine(agenda, [], 9, 17)!.freeMinutes).toBe(480);
  });

  it("only counts time from now, and overlaps once", () => {
    expect(capacityLine([ev(8, 10), ev(9.5, 11)], [], 9.5, 12)!.freeMinutes).toBe(60);
  });

  it("leaves out tasks already blocked on the calendar", () => {
    const agenda = [ev(13, 14, { description: "[todoist:a]" })];
    const c = capacityLine(agenda, [task("a", { durationMinutes: 60 }), task("b", { durationMinutes: 20 })], 12, 15)!;
    expect(c.counted).toBe(1);
    expect(c.text).toBe("2h free before wind-down · 20m planned");
  });
});
