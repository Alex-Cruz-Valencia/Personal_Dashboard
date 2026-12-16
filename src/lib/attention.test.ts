import { describe, expect, it } from "vitest";
import { attentionChips, buildAttention, conflictSpans, freeSpans, upNext, upNextKey, upNextWhen } from "./attention";
import type { AgendaEvent, Reply, Task } from "./types";

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name, start, end, kind: "meeting", where: "", ...extra });
const task = (overdueDays: number): Task => ({ name: "T", priority: 2, meta: "", due: "", dueHour: null, overdueDays });
const reply = (id: string, urgency: 1 | 2): Reply => ({ id, from: "A", subject: "S", age: "1h", note: "", urgency, unread: true });
const build = (agenda: AgendaEvent[], extra: { tasks?: Task[]; replies?: Reply[] } = {}) =>
  buildAttention({ agenda, tasks: extra.tasks ?? [], replies: extra.replies ?? [], nowHour: 9 });

describe("conflicts", () => {
  it("flags two different events that overlap", () => {
    expect(build([ev("A", 10, 11), ev("B", 10.5, 11.5)]).map((i) => i.kind)).toEqual(["conflict"]);
  });

  it("doesn't flag one meeting on two calendars against itself", () => {
    expect(build([ev("Team", 10, 11), ev("team ", 10, 11)])).toEqual([]);
    expect(conflictSpans([ev("Team", 10, 11), ev("Team", 10, 11)])).toEqual([]);
  });

  it("still flags the same name at different times", () => {
    expect(build([ev("Team", 10, 11), ev("Team", 10.5, 11.5)])).toHaveLength(1);
  });

  it("ignores an event marked free", () => {
    expect(build([ev("A", 10, 11), ev("Hold", 10, 11, { free: true })])).toEqual([]);
    expect(freeSpans([ev("Hold", 10, 11, { free: true })], 10, 11)).toHaveLength(1);
  });

  it("ignores an invitation not answered yet, but not a maybe", () => {
    const invite = ev("Invite", 10, 11, { response: "needsAction" });
    expect(build([ev("A", 10, 11), invite])).toEqual([]);
    expect(conflictSpans([ev("A", 10, 11), invite])).toEqual([]);
    expect(freeSpans([invite], 10, 11)).toHaveLength(1);
    expect(build([ev("A", 10, 11), ev("Maybe", 10.5, 11, { response: "tentative" })]).map((i) => i.kind)).toEqual(["conflict"]);
    expect(build([ev("A", 10, 11), ev("Yes", 10.5, 11, { response: "accepted" })]).map((i) => i.kind)).toEqual(["conflict"]);
  });

  it("doesn't call a turnaround tight because of an unanswered invitation", () => {
    expect(build([ev("A", 10, 11), ev("Invite", 11.05, 12, { response: "needsAction" })])).toEqual([]);
    expect(build([ev("A", 10, 11), ev("B", 11.05, 12)]).map((i) => i.kind)).toEqual(["tight"]);
  });

  it("still gives an unanswered invitation the Now/Next readout, unlike a free event", () => {
    expect(upNext([ev("Invite", 10, 11, { response: "needsAction" })], 9.9)?.name).toBe("Invite");
    expect(upNext([ev("Hold", 10, 11, { free: true })], 9.9)).toBeNull();
  });

  it("ignores what's already over", () => {
    expect(build([ev("A", 7, 8), ev("B", 7.5, 8.5)])).toEqual([]);
  });
});

describe("chips", () => {
  it("rolls items into one chip per kind, with real counts", () => {
    const chips = attentionChips(
      build([ev("A", 10, 11), ev("B", 10.5, 11.5), ev("C", 13, 14), ev("D", 13.5, 14.5)], {
        tasks: [task(1), task(2), task(3)],
        replies: [reply("x", 1), reply("y", 2), reply("z", 2)],
      }),
    );
    expect(chips.map((c) => `${c.count} ${c.label}`)).toEqual(["2 conflicts", "3 overdue", "1 blocking someone", "2 replies waiting"]);
  });

  it("uses the singular for one", () => {
    expect(attentionChips(build([ev("A", 10, 11), ev("B", 10.5, 11.5)]))[0].label).toBe("conflict");
  });
});

describe("waiting on others", () => {
  it("rolls sent emails into one chip, naming the longest wait", () => {
    const waiting = [
      { id: "a", to: "Sam", subject: "S", days: 3, url: "", lastId: "m1" },
      { id: "b", to: "Priya", subject: "P", days: 8, url: "", lastId: "m2" },
    ];
    const items = buildAttention({ agenda: [], tasks: [], replies: [], waiting, nowHour: 9 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "waiting", count: 2, detail: "Longest: Priya, 8 days", waitingIds: ["a", "b"] });
    expect(attentionChips(items)[0].label).toBe("waiting on others");
  });
});

describe("upNext and its readout", () => {
  const clock = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
  const span = (m: number) => `${m} min`;

  it("returns the event under way, with the event itself", () => {
    const meeting = ev("Standup", 9, 9.5);
    const n = upNext([meeting, ev("Later", 11, 12)], 9.25);
    expect(n).toMatchObject({ mode: "now", name: "Standup", minutes: 15 });
    expect(n?.event).toBe(meeting);
  });

  it("returns the next event when nothing is under way, and null when the day is clear", () => {
    expect(upNext([ev("Lunch", 12, 13)], 10)).toMatchObject({ mode: "next", name: "Lunch", minutes: 120 });
    expect(upNext([ev("Done", 8, 9)], 10)).toBeNull();
  });

  it("leads with the clock time, then the countdown", () => {
    expect(upNextWhen(upNext([ev("Eye doctor", 14.75, 15.75)], 13)!, clock, span)).toBe("14:45 · in 105 min");
    expect(upNextWhen(upNext([ev("Standup", 9, 9.5)], 9.25)!, clock, span)).toBe("until 9:30 · 15 min left");
  });

  it("keys the readout per event and day, so × hides only that event", () => {
    const a = ev("Eye doctor", 14.75, 15.75, { id: "cal:abc" });
    expect(upNextKey("2026-12-09", a)).toBe("2026-12-09|cal:abc|14.75");
    expect(upNextKey("2026-12-10", a)).not.toBe(upNextKey("2026-12-09", a));
    // Work events have no id: the name and start stand in, so a same-named later event differs.
    expect(upNextKey("2026-12-09", ev("Sync", 10, 11))).not.toBe(upNextKey("2026-12-09", ev("Sync", 15, 16)));
  });
});
