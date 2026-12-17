import { describe, expect, it } from "vitest";
import { MOCK_ARC, MOCK_TODAY, MOCK_USER, MOCK_WEATHER } from "../mock-data";
import type { DashboardData, Task } from "../types";
import { fitInto, focusView, doNextReason, pickDoNext, rankTasks } from "./focus";

const task = (over: Partial<Task>): Task => ({ name: "Task", priority: 2, meta: "Work", due: "Today", dueHour: null, ...over });

function data(over: Partial<DashboardData> = {}): DashboardData {
  return {
    user: MOCK_USER,
    today: { ...MOCK_TODAY, iso: "2026-12-04", nowHour: 9 },
    weather: MOCK_WEATHER,
    dayNote: "",
    tasks: [],
    agenda: [],
    replies: [],
    waiting: [],
    messages: [],
    comms: false,
    channels: [],
    okConflicts: [],
    arc: MOCK_ARC,
    weatherArc: MOCK_ARC,
    googleReconnect: false,
    week: null,
    ai: false,
    canAddTasks: true,
    clarifyCount: null,
    connections: { list: [], health: "ok", mcp: { state: "off", writes: false, last: null, detail: "", chat: null }, storage: { kind: "file", problem: null }, version: { app: null, commit: null, env: "local", message: null, url: null } },
    allDay: [],
    triage: {},
    nudges: {},
    issues: [],
    sources: { weather: "live", tasks: "live", calendar: "live", email: "live", summary: "live" },
    ...over,
  };
}

describe("rankTasks", () => {
  it("puts overdue first, then deadlines, then due soon, then priority", () => {
    const ranked = rankTasks(
      [
        task({ id: "p1", name: "Urgent", todoistPriority: 1 }),
        task({ id: "soon", name: "Call", dueHour: 10.5, todoistPriority: 4 }),
        task({ id: "late", name: "Old", overdueDays: 2, todoistPriority: 4 }),
        task({ id: "dl", name: "Report", deadline: "2026-12-04", todoistPriority: 4 }),
        task({ id: "plain", name: "Someday", todoistPriority: 4 }),
      ],
      "2026-12-04",
      9,
    );
    expect(ranked.map((r) => r.id)).toEqual(["late", "dl", "soon", "p1", "plain"]);
    expect(ranked[0].why).toEqual(["overdue 2 days"]);
    expect(ranked[2].why).toEqual(["due at 10:30am"]);
    expect(ranked[4].why).toEqual(["due today"]);
  });

  it("counts a task with no planned time as 30 minutes", () => {
    expect(rankTasks([task({})], "2026-12-04", 9)[0].minutes).toBe(30);
    expect(rankTasks([task({ durationMinutes: 50 })], "2026-12-04", 9)[0].minutes).toBe(50);
  });
});

describe("fitInto", () => {
  it("takes tasks in rank order, skipping one that's too long", () => {
    const r = rankTasks(
      [task({ id: "a", todoistPriority: 1, durationMinutes: 40 }), task({ id: "b", todoistPriority: 2, durationMinutes: 60 }), task({ id: "c", todoistPriority: 3 })],
      "2026-12-04",
      9,
    );
    expect(fitInto(r, 75).map((x) => x.id)).toEqual(["a", "c"]);
  });
});

describe("focusView", () => {
  it("finds the next free stretch and what fits, without booking anything", () => {
    const v = focusView(
      data({
        tasks: [task({ id: "a", name: "Write memo", todoistPriority: 1 })],
        agenda: [{ name: "Standup", where: "", start: 10, end: 10.5, kind: "meeting" }],
      }),
      21,
    );
    expect(v.commitment).toBe("Next: Standup (60 min away)");
    expect(v.nextFreeTime).toEqual({ from: "9:00am", until: "10:00am", minutes: 60 });
    expect(v.fitsInNextFreeTime).toEqual(["Write memo (30 min)"]);
    expect(v.focusNext[0]).toEqual({ id: "a", name: "Write memo", project: "Work", minutes: 30, why: ["P1"] });
    expect(v.notes).toContain("A suggestion only: nothing is booked on the calendar.");
  });

  it("gives a recommended action for a conflict", () => {
    const v = focusView(
      data({
        agenda: [
          { name: "Review", where: "", start: 11, end: 12, kind: "meeting" },
          { name: "Lunch", where: "", start: 11.5, end: 12.5, kind: "personal" },
        ],
      }),
      21,
    );
    expect(v.calendarFlags[0]).toMatchObject({ kind: "conflict", title: "Review overlaps Lunch" });
    expect(v.calendarFlags[0].recommended).toContain("Lunch starts at 11:30am while Review runs until 12:00pm");
  });

  it("ranks nothing from sample tasks, and flags the evening", () => {
    const v = focusView(data({ tasks: [task({})], sources: { weather: "live", tasks: "mock", calendar: "live", email: "live", summary: "live" }, today: { ...MOCK_TODAY, iso: "2026-12-04", nowHour: 22 } }), 21);
    expect(v.focusNext).toEqual([]);
    expect(v.nextFreeTime).toBeNull();
    expect(v.windDown).toContain("past wind-down");
  });

  it("lists messages that need an answer, with their keys", () => {
    const v = focusView(
      data({
        replies: [{ id: "m1", from: "Sam", subject: "Thursday?", age: "1h", note: "Answer yes/no", urgency: 1 }],
        triage: { m1: { id: "m1", action: "reply", reason: "asks", summary: "Checks Thursday" } },
      }),
      21,
    );
    expect(v.answerSoon).toEqual([{ key: "personal:m1", channel: "Personal mail", from: "Sam", where: "Thursday?", summary: "Checks Thursday", suggests: "reply" }]);
  });
});

describe("doNextReason", () => {
  const today = "2026-12-04";
  it("leads with the strongest reason, in sentence case", () => {
    expect(doNextReason(task({ overdueDays: 2 }), today, 9)).toBe("Overdue 2 days");
    expect(doNextReason(task({ deadline: today }), today, 9)).toBe("Deadline today");
    expect(doNextReason(task({ todoistPriority: 1 }), today, 9)).toBe("Priority 1");
    expect(doNextReason(task({ todoistPriority: 4 }), today, 9)).toBe("Due today");
  });
  it("adds the gap it fits, with a time only when the gap is later", () => {
    expect(doNextReason(task({ deadline: today, durationMinutes: 30 }), today, 9, { start: 9, minutes: 45 })).toBe("Deadline today · fits the 45-min gap");
    expect(doNextReason(task({ deadline: today }), today, 9, { start: 14.25, minutes: 90 })).toBe("Deadline today · fits the 1h 30m gap at 2:15pm");
  });
  it("doesn't name a gap that's really a free afternoon", () => {
    expect(doNextReason(task({ deadline: today }), today, 9, { start: 9, minutes: 400 })).toBe("Deadline today");
  });
  it("leaves the gap out when the task is longer", () => {
    expect(doNextReason(task({ deadline: today, durationMinutes: 60 }), today, 9, { start: 9, minutes: 45 })).toBe("Deadline today");
  });
});

describe("pickDoNext", () => {
  it("takes the top-ranked task with an id", () => {
    const tasks = [task({ name: "No id", overdueDays: 9 }), task({ id: "a", name: "P1", todoistPriority: 1 }), task({ id: "b", name: "Late", overdueDays: 1 })];
    const next = pickDoNext(tasks, "2026-12-04", 9);
    expect(next?.task.id).toBe("b");
    expect(next?.reason).toBe("Overdue 1 day");
  });
  it("is null with nothing to pick", () => {
    expect(pickDoNext([task({})], "2026-12-04", 9)).toBeNull();
  });
});
