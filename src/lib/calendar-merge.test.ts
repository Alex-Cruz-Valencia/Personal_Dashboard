import { describe, expect, it } from "vitest";
import { mergeAgendas } from "./calendar-merge";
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
