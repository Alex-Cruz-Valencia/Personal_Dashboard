import { describe, expect, it } from "vitest";
import { attentionChips, buildAttention, compactSpan, meetingRuns } from "./attention";
import type { AgendaEvent } from "./types";

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name, start, end, kind: "meeting", where: "", ...extra });

describe("meetingRuns", () => {
  it("finds three meetings with under 10 minutes between them", () => {
    const runs = meetingRuns([ev("A", 13, 14), ev("B", 14.1, 15), ev("C", 15, 16)]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ start: 13, end: 16 });
    expect(runs[0].events.map((e) => e.name)).toEqual(["A", "B", "C"]);
  });

  it("needs at least three meetings", () => {
    expect(meetingRuns([ev("A", 13, 14), ev("B", 14, 15)])).toEqual([]);
  });

  it("a 10-minute gap is a break", () => {
    expect(meetingRuns([ev("A", 13, 14), ev("B", 14 + 10 / 60, 15), ev("C", 15, 16)])).toEqual([]);
    expect(meetingRuns([ev("A", 13, 14), ev("B", 14 + 9 / 60, 15), ev("C", 15, 16)])).toHaveLength(1);
  });

  it("chains through overlaps and splits on a real break", () => {
    const runs = meetingRuns([
      ev("A", 9, 10), ev("B", 9.5, 10.5), ev("C", 10.5, 11),
      ev("D", 13, 14), ev("E", 14, 15), ev("F", 15, 16),
    ]);
    expect(runs.map((r) => [r.start, r.end, r.events.length])).toEqual([[9, 11, 3], [13, 16, 3]]);
  });

  it("counts one meeting on two calendars once, and skips free and all-day events", () => {
    expect(meetingRuns([ev("A", 13, 14), ev("a", 13, 14), ev("B", 14, 15)])).toEqual([]);
    expect(meetingRuns([ev("A", 13, 14), ev("Hold", 14, 15, { free: true }), ev("B", 15, 16)])).toEqual([]);
    expect(meetingRuns([ev("Day", 0, 24), ev("A", 13, 14), ev("B", 14, 15)])).toEqual([]);
  });

  it("drops runs that are over, keeps one still under way", () => {
    const agenda = [ev("A", 9, 10), ev("B", 10, 11), ev("C", 11, 12)];
    expect(meetingRuns(agenda, 12)).toEqual([]);
    expect(meetingRuns(agenda, 11.5)).toHaveLength(1);
  });
});

describe("runs in the attention list", () => {
  const agenda = [ev("A", 13, 14), ev("B", 14, 15), ev("C", 15.05, 16)];
  const items = buildAttention({ agenda, tasks: [], replies: [], nowHour: 9, todayIso: "2026-12-16" });

  it("replaces the tight pairs inside the run with one item", () => {
    expect(items.map((i) => i.kind)).toEqual(["run"]);
    expect(items[0]).toMatchObject({ count: 3, span: { start: 13, end: 16 } });
    expect(items[0].okKey).toMatch(/^run\|2026-12-16\|/);
  });

  it("keeps a tight pair outside any run", () => {
    const more = buildAttention({ agenda: [...agenda, ev("D", 18, 19), ev("E", 19, 20)], tasks: [], replies: [], nowHour: 9 });
    expect(more.map((i) => i.kind)).toEqual(["run", "tight"]);
  });

  it("gives each run its own chip", () => {
    const two = buildAttention({
      agenda: [...agenda, ev("D", 17, 18), ev("E", 18, 19), ev("F", 19, 20)],
      tasks: [],
      replies: [],
      nowHour: 9,
    });
    const chips = attentionChips(two);
    expect(chips.map((c) => [c.count, c.label])).toEqual([[3, "back-to-back"], [3, "back-to-back"]]);
  });
});

describe("compactSpan", () => {
  it("drops :00 and repeats am/pm only when it changes", () => {
    expect(compactSpan(13, 16)).toBe("1–4pm");
    expect(compactSpan(11.5, 13)).toBe("11:30am–1pm");
    expect(compactSpan(9, 10.25)).toBe("9–10:15am");
    expect(compactSpan(0, 12)).toBe("12am–12pm");
  });

  it("uses 24-hour time when asked", () => {
    expect(compactSpan(13, 16, true)).toBe("13:00–16:00");
    expect(compactSpan(9.5, 24, true)).toBe("09:30–00:00");
  });
});
