import { describe, expect, it } from "vitest";
import { MOCK_AGENDA, MOCK_ARC, MOCK_DAY_NOTE, MOCK_REPLIES, MOCK_TASKS, MOCK_TODAY, MOCK_USER, MOCK_WEATHER } from "../mock-data";
import type { TrainingData } from "../health";
import type { DashboardData } from "../types";
import { healthView, messagesView, THIRD_PARTY_NOTE, todayView, tomorrowView, weekView } from "./views";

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
    okConflicts: [],
    arc: MOCK_ARC,
    weatherArc: MOCK_ARC,
    googleReconnect: false,
    week: null,
    ai: false,
    canAddTasks: true,
    clarifyCount: null,
    connections: { list: [], health: "ok", mcp: { state: "off", writes: false, last: null, detail: "", chat: null }, storage: { kind: "file", problem: null }, version: { commit: null, env: "local", message: null, url: null } },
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
