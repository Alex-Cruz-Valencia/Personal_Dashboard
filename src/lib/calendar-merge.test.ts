import { describe, expect, it } from "vitest";
import { mergeAgendas, mergeDays } from "./calendar-merge";
import type { AgendaEvent } from "./types";

const ev = (over: Partial<AgendaEvent>): AgendaEvent => ({ name: "Standup", where: "", start: 9, end: 9.5, kind: "meeting", ...over });

describe("mergeAgendas", () => {
  it("drops an invitation already on my calendar, keeping my editable copy", () => {
    const mine = ev({ id: "cal:1", uid: "abc@google.com" });
    const work = ev({ uid: "abc@google.com", name: "Standup (DALI)" });
    expect(mergeAgendas([mine], [work])).toEqual([mine]);
  });

  it("drops a same-name, same-time copy with a different uid", () => {
    const mine = ev({ id: "cal:1", uid: "a" });
    expect(mergeAgendas([mine], [ev({ uid: "b", name: " standup " })])).toHaveLength(1);
  });

  it("keeps different meetings, and de-duplicates between the extra calendars", () => {
    const work = ev({ uid: "w", name: "Design crit", start: 13, end: 14 });
    const school = ev({ uid: "w", name: "Design crit", start: 13, end: 14 });
    const lecture = ev({ uid: "s", name: "COSC 50", start: 10, end: 11.25 });
    const out = mergeAgendas([ev({ id: "x" })], [work], [school, lecture]);
    expect(out.map((e) => e.name)).toEqual(["Standup", "COSC 50", "Design crit"]);
  });

  it("treats the same invitation at another time as another occurrence", () => {
    const out = mergeAgendas([ev({ uid: "r" })], [ev({ uid: "r", start: 15, end: 15.5 })]);
    expect(out).toHaveLength(2);
  });
});

describe("a rescheduled meeting", () => {
  const copy = (sequence: number, key = "m|one") => ({ key, sequence });

  it("shows once, at the new time, when another calendar still has the old one", () => {
    const mine = ev({ id: "cal:1", uid: "m", copy: copy(1), start: 15, end: 15.5 });
    const work = ev({ uid: "m", copy: copy(0), start: 13, end: 13.5 });
    expect(mergeAgendas([mine], [work])).toEqual([mine]);
  });

  it("trusts the newest revision, even when mine is the one behind", () => {
    const mine = ev({ id: "cal:1", uid: "m", copy: copy(0), start: 13, end: 13.5 });
    const work = ev({ uid: "m", copy: copy(1), start: 15, end: 15.5 });
    expect(mergeAgendas([mine], [work])).toEqual([work]);
  });

  it("keeps mine when the revisions can't tell", () => {
    const mine = ev({ id: "cal:1", uid: "m", copy: copy(0), start: 15, end: 15.5 });
    expect(mergeAgendas([mine], [ev({ uid: "m", copy: copy(0), start: 13 })])).toEqual([mine]);
  });

  it("leaves its old day when it moved to another one", () => {
    const mine = ev({ id: "cal:1", uid: "m", copy: copy(1) });
    const work = ev({ uid: "m", copy: copy(0) });
    expect(mergeDays([[], [mine]], [[[work], []]])).toEqual([[], [mine]]);
  });

  it("keeps other occurrences, a series that repeats within a day, and unread days", () => {
    const mon = ev({ id: "cal:1", uid: "r", copy: copy(0, "r|2026-12-28") });
    const tue = ev({ uid: "r", copy: copy(0, "r|2026-12-29") });
    expect(mergeDays([[mon], []], [[[], [tue]]])).toEqual([[mon], [tue]]);
    const twice = [ev({ uid: "d", copy: copy(0, "d|x") }), ev({ uid: "d", copy: copy(0, "d|x"), start: 17, end: 18 })];
    expect(mergeAgendas([], twice)).toHaveLength(2);
    expect(mergeDays([[mon], null], [[[], [tue]]])).toEqual([[mon], null]);
  });
});
