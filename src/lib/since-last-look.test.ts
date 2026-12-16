import { describe, expect, it } from "vitest";
import {
  cameBack,
  diffSnapshots,
  hashId,
  LAST_LOOK_AFTER_MS,
  LAST_LOOK_MAX_MS,
  parseSnapshot,
  sinceLine,
  takeSnapshot,
  type LookInput,
} from "./since-last-look";

const base: LookInput = {
  at: 1_000_000,
  day: "2026-12-16",
  messages: ["gmail:a", "slack:b"],
  events: [
    { key: "cal:1", start: 9, end: 10 },
    { key: "cal:2", start: 14, end: 15 },
  ],
  tasks: ["t1", "t2", "t3"],
};

describe("takeSnapshot", () => {
  it("keeps hashes and times, never the raw ids", () => {
    const snap = takeSnapshot({ ...base, messages: ["gmail:Quarterly plan from Dana"] });
    const raw = JSON.stringify(snap);
    expect(raw).not.toContain("Dana");
    expect(raw).not.toContain("cal:1");
    expect(snap.events?.[hashId("cal:1")]).toBe("9-10");
  });

  it("leaves out slices that aren't live", () => {
    const snap = takeSnapshot({ ...base, messages: null, tasks: null });
    expect(snap.messages).toBeUndefined();
    expect(snap.tasks).toBeUndefined();
    expect(snap.events).toBeDefined();
  });

  it("hashes are stable and short", () => {
    expect(hashId("x")).toBe(hashId("x"));
    expect(hashId("x")).not.toBe(hashId("y"));
    expect(hashId("a long id ".repeat(20)).length).toBeLessThanOrEqual(7);
  });
});

describe("diffSnapshots", () => {
  const before = takeSnapshot(base);

  it("counts new messages, moved and new events, and tasks that left", () => {
    const now = takeSnapshot({
      ...base,
      at: base.at + LAST_LOOK_AFTER_MS,
      messages: ["gmail:a", "slack:b", "gmail:c", "work:d"],
      events: [
        { key: "cal:1", start: 9.5, end: 10.5 },
        { key: "cal:2", start: 14, end: 15 },
        { key: "cal:3", start: 16, end: 17 },
      ],
      tasks: ["t2"],
    });
    expect(diffSnapshots(before, now)).toEqual({
      newMessages: 2,
      newEvents: 1,
      movedEvents: 1,
      goneEvents: 0,
      tasksGone: 2,
      newTasks: 0,
      compared: 3,
    });
  });

  it("compares only messages across days", () => {
    const now = takeSnapshot({ ...base, day: "2026-12-17", events: [], tasks: [] });
    const d = diffSnapshots(before, now);
    expect(d.compared).toBe(1);
    expect(d.goneEvents + d.tasksGone).toBe(0);
  });

  it("skips a slice missing on either side", () => {
    const now = takeSnapshot({ ...base, messages: null });
    expect(diffSnapshots(before, now).compared).toBe(2);
  });

  it("counts cancelled events", () => {
    const now = takeSnapshot({ ...base, events: [{ key: "cal:1", start: 9, end: 10 }] });
    expect(diffSnapshots(before, now).goneEvents).toBe(1);
  });
});

describe("sinceLine", () => {
  const zero = { newMessages: 0, newEvents: 0, movedEvents: 0, goneEvents: 0, tasksGone: 0, newTasks: 0, compared: 2 };

  it("says what changed, singular and plural", () => {
    expect(sinceLine({ ...zero, newMessages: 2, movedEvents: 1, tasksGone: 3 }, "2:10pm")).toBe(
      "Since 2:10pm: 2 new messages, 1 event moved, 3 tasks done or moved.",
    );
    expect(sinceLine({ ...zero, newMessages: 1, newEvents: 1, goneEvents: 2, newTasks: 1 }, "9:00am")).toBe(
      "Since 9:00am: 1 new message, 1 new event, 2 events gone, 1 new task.",
    );
  });

  it("says so when nothing changed", () => {
    expect(sinceLine(zero, "8:05am")).toBe("Since 8:05am: nothing new.");
  });

  it("stays quiet when nothing was compared", () => {
    expect(sinceLine({ ...zero, compared: 0 }, "8:05am")).toBeNull();
  });
});

describe("parseSnapshot and cameBack", () => {
  it("round-trips and rejects junk", () => {
    const snap = takeSnapshot(base);
    expect(parseSnapshot(JSON.stringify(snap))).toEqual(snap);
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot("{")).toBeNull();
    expect(parseSnapshot(JSON.stringify({ v: 2, at: 1, day: "x" }))).toBeNull();
    expect(parseSnapshot(JSON.stringify({ v: 1, at: 1, day: "x", messages: [1] }))?.messages).toBeUndefined();
  });

  it("needs half an hour away, and not days", () => {
    const snap = takeSnapshot(base);
    expect(cameBack(snap, base.at + LAST_LOOK_AFTER_MS - 1)).toBe(false);
    expect(cameBack(snap, base.at + LAST_LOOK_AFTER_MS)).toBe(true);
    expect(cameBack(snap, base.at + LAST_LOOK_MAX_MS + 1)).toBe(false);
    expect(cameBack(null, base.at + LAST_LOOK_AFTER_MS)).toBe(false);
  });
});
