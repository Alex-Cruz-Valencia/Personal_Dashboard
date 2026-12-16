import { describe, expect, it } from "vitest";
import {
  aheadDays,
  doneSummary,
  nextMondayIso,
  slippedTasks,
  weekdayOf,
  weeklyClosing,
  weeklyPromptText,
  weeklyReviewDue,
  weeklySlot,
  weekShapeLine,
  weekStartIso,
} from "./weekly-review";
import type { Task, WeekDay } from "./types";

// 2026-12-18 is a Friday; 12-19 Saturday; 12-20 Sunday; 12-21 Monday.
const FRI = "2026-12-18";
const SAT = "2026-12-19";
const SUN = "2026-12-20";
const MON = "2026-12-21";

const task = (id: string, overdueDays?: number): Task => ({ id, name: id, priority: 2, meta: "", due: "", dueHour: null, overdueDays });

const day = (iso: string, name: string, over: Partial<WeekDay> = {}): WeekDay => ({
  iso,
  name,
  date: iso.slice(8),
  isToday: false,
  bookedHours: 2,
  eventCount: 1,
  tasksDue: 0,
  heavy: false,
  events: [],
  tasks: [],
  ...over,
});

describe("week dates", () => {
  it("knows the weekday", () => {
    expect(weekdayOf(FRI)).toBe(5);
    expect(weekdayOf(SUN)).toBe(0);
  });

  it("starts the week on Monday, Sunday included in the week before", () => {
    expect(weekStartIso(FRI)).toBe("2026-12-14");
    expect(weekStartIso(SUN)).toBe("2026-12-14");
    expect(weekStartIso(MON)).toBe(MON);
  });

  it("moves to next Monday from Friday and from Sunday", () => {
    expect(nextMondayIso(FRI)).toBe(MON);
    expect(nextMondayIso(SUN)).toBe(MON);
    expect(nextMondayIso(MON)).toBe("2026-12-28");
  });
});

describe("weeklyReviewDue", () => {
  it("offers Friday's from the afternoon through the weekend", () => {
    expect(weeklyReviewDue("fri", FRI, 14.9)).toBe(false);
    expect(weeklyReviewDue("fri", FRI, 15)).toBe(true);
    expect(weeklyReviewDue("fri", SAT, 9)).toBe(true);
    expect(weeklyReviewDue("fri", SUN, 22)).toBe(true);
    expect(weeklyReviewDue("fri", MON, 16)).toBe(false);
  });

  it("offers Sunday's only on Sunday afternoon", () => {
    expect(weeklyReviewDue("sun", FRI, 16)).toBe(false);
    expect(weeklyReviewDue("sun", SUN, 10)).toBe(false);
    expect(weeklyReviewDue("sun", SUN, 15)).toBe(true);
  });

  it("never offers it when off", () => {
    expect(weeklyReviewDue("off", SUN, 18)).toBe(false);
  });

  it("names one slot for the whole weekend", () => {
    expect(weeklySlot(FRI)).toBe(weeklySlot(SUN));
    expect(weeklySlot(MON)).not.toBe(weeklySlot(SUN));
  });
});

it("lists slipped tasks oldest first, skipping undated-today and id-less ones", () => {
  const tasks = [task("today"), task("late", 1), task("later", 9), { ...task("x", 3), id: undefined }];
  expect(slippedTasks(tasks).map((t) => t.id)).toEqual(["later", "late"]);
});

describe("next week's shape", () => {
  it("keeps only the days after today", () => {
    const week = [day(FRI, "Fri", { isToday: true }), day(SAT, "Sat"), day(SUN, "Sun")];
    expect(aheadDays(week, FRI).map((d) => d.iso)).toEqual([SAT, SUN]);
    expect(aheadDays(null, FRI)).toEqual([]);
  });

  it("names heavy days and the booked total", () => {
    const days = [day(MON, "Mon", { bookedHours: 7, heavy: true }), day("2026-12-22", "Tue", { bookedHours: 1.2 }), day("2026-12-23", "Wed", { bookedHours: 6.5, heavy: true }), day("2026-12-24", "Thu", { bookedHours: 6, heavy: true })];
    expect(weekShapeLine(days)).toBe("20.5h booked. Heavy: Mon, Wed and Thu.");
  });

  it("says when no day is heavy", () => {
    expect(weekShapeLine([day(MON, "Mon")])).toBe("2h booked, no heavy days.");
  });

  it("says nothing when no day could be read", () => {
    expect(weekShapeLine([day(MON, "Mon", { bookedHours: null, tasksDue: null })])).toBeNull();
    expect(weekShapeLine([])).toBeNull();
  });
});

it("groups what got done by project, biggest first, and counts each day", () => {
  const s = doneSummary([
    { id: "1", name: "a", day: "2026-12-15", project: "Work", projectColor: "#111" },
    { id: "2", name: "b", day: "2026-12-15", project: "Home" },
    { id: "3", name: "c", day: "2026-12-16", project: "Work" },
    { id: "4", name: "d", day: "2026-12-16" },
  ]);
  expect(s.count).toBe(4);
  expect(s.projects).toEqual([
    { name: "Work", color: "#111", count: 2 },
    { name: "Home", color: undefined, count: 1 },
    { name: "No project", color: undefined, count: 1 },
  ]);
  expect(s.byDay).toEqual({ "2026-12-15": 2, "2026-12-16": 2 });
});

it("words the prompt with counts only", () => {
  expect(weeklyPromptText(2, 5)).toBe("Weekly review: 2 slipped, 5 to clarify. Close out the week?");
  expect(weeklyPromptText(0, null)).toBe("Weekly review: close out the week?");
  expect(weeklyPromptText(1, 0)).toBe("Weekly review: 1 slipped. Close out the week?");
});

it("sums up the pass, leaving out empty parts", () => {
  expect(weeklyClosing({ moved: 2, someday: 1, deleted: 0 })).toBe("2 moved · 1 to Someday");
  expect(weeklyClosing({ moved: 0, someday: 0, deleted: 0 })).toBe("");
});
