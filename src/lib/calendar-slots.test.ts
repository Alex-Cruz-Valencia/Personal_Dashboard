import { describe, expect, it } from "vitest";
import { calendarSlots, nextQuarter, slotWindowEnd } from "./calendar-slots";
import type { AgendaEvent } from "./types";

const ev = (start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name: "E", start, end, kind: "meeting", where: "", ...extra });

describe("nextQuarter", () => {
  it("rounds up to the quarter hour and keeps an exact one", () => {
    expect(nextQuarter(9.1)).toBe(9.25);
    expect(nextQuarter(9.25)).toBe(9.25);
    expect(nextQuarter(9)).toBe(9);
  });
});

describe("calendarSlots", () => {
  it("offers each free gap the task fits in, from now, soonest first", () => {
    const slots = calendarSlots([ev(10, 11), ev(12, 13)], 9.1, 30, 14);
    expect(slots.map((s) => [s.start, s.end])).toEqual([
      [9.25, 9.75],
      [11, 11.5],
      [13, 13.5],
    ]);
    expect(slots[0].freeMinutes).toBe(45);
  });

  it("skips gaps shorter than the task", () => {
    expect(calendarSlots([ev(9.5, 10)], 9, 45, 10.5)).toEqual([]);
    expect(calendarSlots([ev(10, 11)], 9, 60, 12).map((s) => s.start)).toEqual([9, 11]);
  });

  it("gives a long gap a second start an hour on", () => {
    expect(calendarSlots([], 13, 30, 17).map((s) => s.start)).toEqual([13, 14]);
  });

  it("ignores free and all-day events, like the calendar's gaps do", () => {
    const starts = calendarSlots([ev(9, 12, { free: true }), ev(0, 24, { allDay: true })], 9, 60, 11).map((s) => s.start);
    expect(starts).toEqual([9, 10]);
  });

  it("has nothing once the day's window is too short", () => {
    expect(calendarSlots([], 20.9, 30, 21)).toEqual([]);
  });

  it("caps the list", () => {
    const busy = [ev(9.5, 10), ev(10.5, 11), ev(11.5, 12), ev(12.5, 13)];
    expect(calendarSlots(busy, 9, 30, 15, 3)).toHaveLength(3);
  });
});

describe("slotWindowEnd", () => {
  it("is wind down until it passes, then midnight", () => {
    expect(slotWindowEnd(14, 21)).toBe(21);
    expect(slotWindowEnd(22, 21)).toBe(24);
  });
});
