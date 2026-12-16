import { describe, expect, it } from "vitest";
import { agendaRows, aheadDays, dayEvents } from "./calendar-agenda";
import type { AgendaEvent, WeekDay } from "./types";

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name, where: "", start, end, kind: "meeting", ...extra });
const day = (iso: string, isToday: boolean, events: AgendaEvent[] | null): WeekDay => ({ iso, name: "Mon", date: "14", isToday, bookedHours: 0, eventCount: events?.length ?? null, tasksDue: null, heavy: false, events, tasks: null });

describe("agendaRows", () => {
  it("lists an unanswered invitation without letting it fill the free time", () => {
    const rows = agendaRows([ev("Invite", 11, 12, { response: "needsAction" })], 10, 13);
    expect(rows.map((r) => (r.kind === "free" ? `free ${r.start}-${r.end}` : r.event.name))).toEqual(["Invite", "free 10-13"]);
  });

  it("lists what's left with the free time between, to wind-down", () => {
    const rows = agendaRows([ev("Past", 8, 9), ev("Lunch", 12, 13), ev("Standup", 10, 10.25)], 10.1, 21);
    expect(rows.map((r) => (r.kind === "free" ? `free ${r.start}-${r.end}` : `${r.event.name}${r.now ? " (now)" : ""}`))).toEqual([
      "Standup (now)",
      "free 10.25-12",
      "Lunch",
      "free 13-21",
    ]);
  });

  it("skips gaps under half an hour and all-day events", () => {
    const rows = agendaRows([ev("A", 9, 10), ev("B", 10.25, 11), ev("Holiday", 0, 24, { allDay: true })], 9, 11.2);
    expect(rows.map((r) => r.kind)).toEqual(["event", "event"]);
  });

  it("lists free-marked events without letting them fill time", () => {
    const rows = agendaRows([ev("Maybe", 10, 12, { free: true })], 9, 13);
    expect(rows.map((r) => (r.kind === "free" ? `free ${r.start}-${r.end}` : r.event.name))).toEqual(["Maybe", "free 9-13"]);
  });

  it("is empty after wind-down with nothing left", () => {
    expect(agendaRows([], 22, 22)).toEqual([]);
  });
});

describe("aheadDays", () => {
  it("keeps the days after today with something on, at most three", () => {
    const week = [day("d0", true, [ev("x", 9, 10)]), day("d1", false, []), day("d2", false, [ev("a", 9, 10)]), day("d3", false, null), day("d4", false, [ev("b", 9, 10)]), day("d5", false, [ev("c", 9, 10)]), day("d6", false, [ev("d", 9, 10)])];
    expect(aheadDays(week).map((d) => d.iso)).toEqual(["d2", "d4", "d5"]);
    expect(aheadDays(null)).toEqual([]);
  });

  it("puts all-day events first, then by start", () => {
    const d = day("d1", false, [ev("Late", 15, 16), ev("Trip", 0, 24, { allDay: true }), ev("Early", 8, 9)]);
    expect(dayEvents(d).map((e) => e.name)).toEqual(["Trip", "Early", "Late"]);
  });
});
