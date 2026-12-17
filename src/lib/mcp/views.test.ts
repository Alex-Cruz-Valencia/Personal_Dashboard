import { describe, expect, it } from "vitest";
import { MOCK_AGENDA, MOCK_ARC, MOCK_DAY_NOTE, MOCK_REPLIES, MOCK_TASKS, MOCK_TODAY, MOCK_USER, MOCK_WEATHER } from "../mock-data";
import type { TrainingData } from "../health";
import type { DashboardData } from "../types";
import { focusView, pickDoNext } from "./focus";
import { clarifyQueueView, healthView, messagesView, THIRD_PARTY_NOTE, todayView, tomorrowView, weekView } from "./views";

function data(over: Partial<DashboardData> = {}): DashboardData {
  return {
    user: MOCK_USER,
    today: MOCK_TODAY,
    weather: MOCK_WEATHER,
    dayNote: MOCK_DAY_NOTE,
    tasks: MOCK_TASKS,
    agenda: MOCK_AGENDA,
    replies: MOCK_REPLIES.map((r, i) => ({ ...r, id: `m${i}` })),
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

describe("todayView", () => {
  it("lists live events, tasks and weather with readable times", () => {
    const v = todayView(data(), 21);
    expect(v.events.length).toBe(MOCK_AGENDA.filter((e) => !e.allDay).length);
    expect(v.events[0].time).toMatch(/^\d{1,2}:\d{2}(am|pm)–\d{1,2}:\d{2}(am|pm)$/);
    expect(v.tasks.map((t) => t.name)).toEqual(MOCK_TASKS.map((t) => t.name));
    expect(v.weather?.place).toBe(MOCK_WEATHER.place);
    expect(v.notes).toEqual([THIRD_PARTY_NOTE]);
  });

  it("never passes sample rows off as real, and says why", () => {
    const v = todayView(
      data({
        sources: { weather: "off", tasks: "mock", calendar: "mock", email: "live", summary: "live" },
        issues: [{ service: "todoist", kind: "auth", what: "Today's tasks", reason: "Todoist rejected the token (401)" }],
      }),
      21,
    );
    expect(v.events).toEqual([]);
    expect(v.tasks).toEqual([]);
    expect(v.weather).toBeNull();
    expect(v.freeTime).toEqual([]);
    expect(v.notes.join(" ")).toContain("Todoist rejected the token (401)");
    expect(v.notes.join(" ")).toContain("Weather: not connected");
  });

  it("returns today's one thing, or a reasoned Do next without one", () => {
    const tasks = [
      { id: "a", name: "Write report", priority: 2 as const, meta: "Work", due: "Today", dueHour: null, overdueDays: 2 },
      { id: "b", name: "Call back", priority: 1 as const, meta: "Home", due: "Today", dueHour: null },
    ];
    const today = { ...MOCK_TODAY, iso: "2026-12-04", nowHour: 9 };
    const none = todayView(data({ tasks, today, agenda: [] }), 21);
    expect(none.highlight).toBeNull();
    expect(none.nextUp).toMatchObject({ id: "a", name: "Write report", why: expect.stringMatching(/^Overdue 2 days/) });

    const picked = todayView(data({ tasks, today, agenda: [], highlights: { today: { taskId: "b", name: "Old name" }, tomorrow: null } }), 21);
    expect(picked.highlight).toMatchObject({ id: "b", name: "Call back", onTodaysList: true });
    expect(picked.nextUp).toBeNull();

    const gone = todayView(data({ tasks, today, highlights: { today: { taskId: "z", name: "Done already" }, tomorrow: null } }), 21);
    expect(gone.highlight).toEqual({ id: "z", name: "Done already", onTodaysList: false });

    // After wind-down there's no Do next, and sample tasks never get one.
    expect(todayView(data({ tasks, today: { ...today, nowHour: 22 } }), 21).nextUp).toBeNull();
    expect(todayView(data({ tasks, today, sources: { weather: "live", tasks: "mock", calendar: "live", email: "live", summary: "live" } }), 21).nextUp).toBeNull();
  });

  it("names the same task as the page's Do next and get_focus's first pick", () => {
    const tasks = [
      { id: "p1", name: "Priority one", priority: 1 as const, todoistPriority: 1 as const, meta: "Work", due: "Today", dueHour: null },
      { id: "dl", name: "Deadline today", priority: 3 as const, meta: "Work", due: "Today", dueHour: null, deadline: "2026-12-04" },
      { id: "soon", name: "Due at 10", priority: 2 as const, meta: "Home", due: "Today", dueHour: 10 },
      { id: "late", name: "Overdue", priority: 3 as const, meta: "Home", due: "Today", dueHour: null, overdueDays: 1 },
    ];
    const today = { ...MOCK_TODAY, iso: "2026-12-04", nowHour: 9 };
    for (const list of [tasks, tasks.slice(0, 3), tasks.slice(0, 2), [tasks[0], tasks[2]]]) {
      const d = data({ tasks: list, today, agenda: [] });
      const page = pickDoNext(list, today.iso, today.nowHour);
      expect(page?.task.id).toBe(focusView(d, 21).focusNext[0]?.id);
      expect(todayView(d, 21).nextUp?.id).toBe(page?.task.id);
    }
  });

  it("flags a conflict until it's marked fine", () => {
    const agenda = [
      { id: "a", name: "Standup", where: "", start: 10, end: 11, kind: "meeting" as const },
      { id: "b", name: "1:1", where: "", start: 10.5, end: 11.5, kind: "meeting" as const },
    ];
    const flagged = todayView(data({ agenda }), 21);
    expect(flagged.calendarFlags).toEqual([{ kind: "conflict", title: "Standup overlaps 1:1", detail: expect.any(String) }]);
    const key = `conflict|${MOCK_TODAY.iso}|a@10-11|b@10.5-11.5`;
    expect(todayView(data({ agenda, okConflicts: [key] }), 21).calendarFlags).toEqual([]);
  });
});

describe("messagesView", () => {
  it("shows personal mail with its AI summary and marks the text as third-party", () => {
    const v = messagesView(data({ triage: { m0: { id: "m0", action: "reply", reason: "asks a question", summary: "Wants a date" } } }));
    const first = v.messages.find((m) => m.ai);
    expect(first?.ai).toEqual({ summary: "Wants a date", suggests: "reply", reason: "asks a question" });
    expect(v.notes).toContain(THIRD_PARTY_NOTE);
    expect(v.notes.join(" ")).toContain("Composio isn't connected");
  });

  it("drops personal mail that couldn't be read and filters by channel", () => {
    expect(messagesView(data({ sources: { weather: "live", tasks: "live", calendar: "live", email: "mock", summary: "live" } })).count).toBe(0);
    expect(messagesView(data(), { channel: "slack" }).count).toBe(0);
    expect(messagesView(data(), { limit: 1 }).count).toBe(1);
  });
});

describe("weekView and tomorrowView", () => {
  const week = [
    { iso: "2026-08-29", name: "Sat", date: "29", isToday: true, bookedHours: 2, eventCount: 1, tasksDue: 1, heavy: false, events: [], tasks: [] },
    {
      iso: "2026-08-30", name: "Sun", date: "30", isToday: false, bookedHours: 1.25, eventCount: 1, tasksDue: 1, heavy: false,
      events: [{ name: "Brunch", where: "", start: 11, end: 12.25, kind: "personal" as const }],
      tasks: [{ name: "Pay rent", priority: 1 as const, dueHour: null }],
    },
  ];

  it("says plainly when there's no week", () => {
    expect(weekView(data()).days).toEqual([]);
  });

  it("gives tomorrow's first event and tasks", () => {
    const v = tomorrowView(data({ week }));
    expect(v.date).toBe("2026-08-30");
    expect(v.glance[0]).toBe("First: 11:00am Brunch");
    expect(v.day?.tasks).toEqual(["Pay rent"]);
    expect(weekView(data({ week })).days[1].bookedHours).toBe(1.3);
  });
});

describe("healthView", () => {
  const base: TrainingData = { source: "live", workouts: [], lifts: [], routines: [{ id: "r1", name: "Push (Mon)", exercises: 6 }], weightUnit: "lbs", syncedAt: "2026-12-07T12:00:00Z", message: null };

  it("never shows sample training as yours", () => {
    expect(healthView({ ...base, source: "sample" }, "2026-12-07")).toEqual({ source: "off", notes: ["Hevy isn't connected on this dashboard."] });
  });

  it("plans only a routine named for today and counts distinct training days", () => {
    const workouts = [
      { id: "1", title: "Push", daysAgo: 0, minutes: 60, exercises: [], date: "2026-12-07" },
      { id: "2", title: "Pull", daysAgo: 1, minutes: 55, exercises: [], date: "2026-12-06" },
      { id: "3", title: "Legs", daysAgo: 1, minutes: 30, exercises: [], date: "2026-12-06" },
    ];
    const v = healthView({ ...base, workouts }, "2026-12-07"); // a Monday
    expect(v.today).toMatchObject({ weekday: "Monday", restDay: false, plannedRoutines: ["Push (Mon)"], completed: ["Push (60 min)"] });
    expect(v.last7Days).toEqual({ trainingDays: 2, target: 5 });
    expect(v.notes?.join(" ")).toContain("browser only");
  });
});

describe("clarifyQueueView", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const day = 86_400_000;
  const items = [
    { kind: "task" as const, id: "t1", title: "evie thing", addedAt: now - 9 * day, priority: 1 as const, dueDate: "2026-12-12" },
    { kind: "email" as const, id: "e1", title: "Lab", from: "Dana", detail: "Can you\n\ncome   Tuesday?", addedAt: now - 2 * day },
    { kind: "email" as const, account: "school" as const, id: "s1", title: "PS6", detail: "x".repeat(500), addedAt: now },
    { kind: "note" as const, id: "n1", title: "onboarding idea", addedAt: now - day },
  ];
  const projects = [
    { id: "in", name: "Inbox", inbox: true },
    { id: "sc", name: "School" },
  ];
  it("counts by source and shapes each item", () => {
    const v = clarifyQueueView(items, projects, [], now);
    expect(v.count).toEqual({ inbox: 1, email: 1, work: 0, school: 1, notion: 1 });
    expect(v.items[0]).toEqual({ n: 1, source: "todoist inbox", id: "t1", daysOld: 9, title: "evie thing", priority: "P1", dueDate: "2026-12-12" });
    expect(v.items[1]).toMatchObject({ source: "personal email", from: "Dana", text: "Can you come Tuesday?" });
    expect(v.items[2].source).toBe("school email");
    expect(v.items[2].text).toHaveLength(400);
    expect(v.items[3]).toEqual({ n: 4, source: "notion in-tray", id: "n1", daysOld: 1, title: "onboarding idea" });
    expect(v.projects).toEqual(["School"]);
    expect(v.notes).toContain(THIRD_PARTY_NOTE);
  });
  it("says what it left out and what couldn't be read", () => {
    const v = clarifyQueueView(items.slice(0, 1), projects, [{ service: "google", what: "Emails labeled @@TO-DO", reason: "Google needs reconnecting", fix: "", kind: "auth" } as never], now, 1);
    expect(v.notes).toEqual(["Emails labeled @@TO-DO: couldn't be read (Google needs reconnecting)."]);
    expect(clarifyQueueView(items, projects, [], now, 2).notes[0]).toBe("Showing the first 2 of 4.");
  });
});
