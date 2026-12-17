import { describe, expect, it } from "vitest";
import { alertBody, alertKey, alertLead, dueAlerts, eventReminders, safeLink } from "./event-alerts";
import type { AgendaEvent } from "./types";

const ev = (name: string, start: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ id: name, name, start, end: start + 1, kind: "meeting", where: "", ...extra });
const names = (list: AgendaEvent[]) => list.map((e) => e.name);
const none = new Set<string>();

describe("dueAlerts", () => {
  it("takes what starts within ten minutes", () => {
    expect(names(dueAlerts([ev("Soon", 9.1), ev("Later", 9.5), ev("Over", 8.9)], 9, "d", none))).toEqual(["Soon"]);
  });

  it("alerts once", () => {
    const e = ev("Soon", 9.1);
    expect(dueAlerts([e], 9, "d", new Set([alertKey("d", e)]))).toEqual([]);
  });

  it("alerts again when an event moves", () => {
    const sent = new Set([alertKey("d", ev("Soon", 9.1))]);
    expect(names(dueAlerts([ev("Soon", 9.15)], 9, "d", sent))).toEqual(["Soon"]);
  });

  it("skips free and all-day events", () => {
    expect(dueAlerts([ev("Hold", 9.1, { free: true }), ev("Trip", 9.1, { allDay: true })], 9, "d", none)).toEqual([]);
  });

  it("skips events you declined or haven't answered, keeps maybe and yes", () => {
    const list = [
      ev("No", 9.1, { response: "declined" }),
      ev("Unanswered", 9.1, { response: "needsAction" }),
      ev("Maybe", 9.1, { response: "tentative" }),
      ev("Yes", 9.1, { response: "accepted" }),
      ev("Mine", 9.1),
    ];
    expect(names(dueAlerts(list, 9, "d", none))).toEqual(["Maybe", "Yes", "Mine"]);
  });

  it("goes out at the event's own reminder", () => {
    // 30 min ahead: a 30-min reminder fires, the default 10 doesn't.
    expect(names(dueAlerts([ev("Reminded", 9.5, { reminders: [30] }), ev("Default", 9.5)], 9, "d", none))).toEqual(["Reminded"]);
    // A 5-min reminder waits past the default's ten.
    expect(dueAlerts([ev("Short", 9.15, { reminders: [5] })], 9, "d", none)).toEqual([]);
  });
});

describe("alertLead", () => {
  it("uses the nearest reminder within the hour, else the default", () => {
    expect(alertLead({ reminders: [5, 30] })).toBe(5);
    expect(alertLead({ reminders: [0] })).toBe(1);
    expect(alertLead({ reminders: [1440] })).toBe(10);
    expect(alertLead({ reminders: [15, 90] })).toBe(15);
    expect(alertLead({})).toBe(10);
  });
});

describe("eventReminders", () => {
  it("reads the calendar's defaults or the event's own, nearest first", () => {
    expect(eventReminders({ useDefault: true }, [30, 10])).toEqual([10, 30]);
    expect(eventReminders({ useDefault: false, overrides: [{ minutes: 15 }, {}, { minutes: 5 }] }, [30])).toEqual([5, 15]);
    expect(eventReminders(undefined, [30])).toEqual([]);
    expect(eventReminders({ useDefault: true })).toEqual([]);
  });
});

it("says when and where", () => {
  expect(alertBody(ev("A", 14, { location: "Room 2" }), 13.9, false)).toBe("In 6 min, 2:00pm · Room 2");
  expect(alertBody(ev("A", 14), 14, true)).toContain("Starting now");
});

it("only opens https links", () => {
  expect(safeLink("https://meet.google.com/x")).toBeDefined();
  expect(safeLink("javascript:alert(1)")).toBeUndefined();
  expect(safeLink(undefined)).toBeUndefined();
});
