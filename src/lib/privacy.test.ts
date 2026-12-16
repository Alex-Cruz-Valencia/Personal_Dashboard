import { describe, expect, it } from "vitest";
import { buildAttention } from "./attention";
import { attachTriage, channelCounts, fromReplies, type Message } from "./messages";
import { MOCK_AGENDA, MOCK_REPLIES, MOCK_TASKS, MOCK_TODAY, MOCK_USER, MOCK_WEATHER } from "./mock-data";
import { healthPrivateSummary, privacyRequested, privateDayNote, redactDashboard, redactEvents, redactOkKeys, EVENT_LABEL, TASK_LABEL } from "./privacy";
import type { AgendaEvent, DashboardData, Task, WeekDay } from "./types";
import type { TrainingData } from "./health";
import { DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";

/** Text that must never survive redaction: every name, place, sender, subject, preview and AI line. */
const SECRETS = [
  "Dentist with Dr Okafor",
  "Room 4B",
  "https://zoom.us/j/secret",
  "Bring the X-ray",
  "priya@example.com",
  "Board prep",
  "File the Henderson taxes",
  "Acme Corp",
  "Q3 launch",
  "@waiting-on-legal",
  "every saturday",
  "Notes about the merger",
  "Jordan Blake",
  "Re: offer letter",
  "Can you sign by Friday?",
  "Blocking her",
  "Sam Lee",
  "Contract follow-up",
  "https://mail.google.com/thread",
  "Taylor in #design",
  "@you in #launch",
  "The deck is wrong on slide 4",
  "https://slack.com/archives/C1/p1",
  "Taylor wants the deck",
  "Answer today",
  "Gentle nudge draft text",
  "Holiday: Grandma's birthday",
  "Lunch with Morgan",
  "Gym with Chris",
  "AI note mentions Henderson",
];

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({
  name,
  start,
  end,
  kind: "meeting",
  where: "",
  ...extra,
});

const agenda: AgendaEvent[] = [
  ev("Dentist with Dr Okafor", 9, 10, {
    id: "priya%40example.com:abc",
    uid: "abc@google.com",
    where: "Room 4B",
    location: "Room 4B",
    meetingLink: "https://zoom.us/j/secret",
    description: "Bring the X-ray",
    attendeeCount: 3,
    htmlLink: "https://calendar.google.com/x",
    color: "grape",
  }),
  ev("Board prep", 9.5, 10.5, { id: "priya%40example.com:def" }),
  // A double booking at the exact same times, on a calendar with no ids (work/school).
  ev("Lunch with Morgan", 12, 13, { kind: "personal" }),
  ev("Gym with Chris", 12, 13, { kind: "personal" }),
  // One meeting on two calendars: the same meeting, not a conflict.
  ev("Board prep", 15, 16),
  ev("board prep ", 15, 16),
];

const tasks: Task[] = [
  {
    id: "t1",
    name: "File the Henderson taxes",
    priority: 1,
    meta: "Acme Corp",
    section: "Q3 launch",
    labels: ["@waiting-on-legal"],
    isRecurring: true,
    recurrence: "every saturday",
    description: "Notes about the merger",
    due: "11:00",
    dueHour: 11,
    overdueDays: 2,
    deadline: "2026-12-12",
    todoistPriority: 1,
    projectColor: "#db4035",
    projectId: "p1",
    sectionId: "s1",
    dueDate: "2026-12-08",
    durationMinutes: 45,
  },
  { id: "t2", name: "Acme Corp renewal", priority: 3, meta: "Acme Corp", due: "—", dueHour: null, todoistPriority: 4 },
];

const messages: Message[] = [
  {
    key: "slack:1",
    channel: "slack",
    sourceId: "1",
    threadTs: "1.0",
    from: "Taylor in #design",
    where: "@you in #launch",
    text: "The deck is wrong on slide 4",
    age: "2h",
    urgency: 1,
    url: "https://slack.com/archives/C1/p1",
    suggestion: { action: "reply", reason: "Answer today", summary: "Taylor wants the deck" },
  },
  { key: "work:2", channel: "work", sourceId: "2", from: "Sam Lee", where: "Contract follow-up", text: "Can you sign by Friday?", age: "1d", urgency: 2 },
];

const week: WeekDay[] = [
  {
    iso: "2026-12-10",
    name: "Thu",
    date: "10",
    isToday: true,
    bookedHours: 2,
    eventCount: 2,
    tasksDue: 1,
    heavy: false,
    events: [ev("Dentist with Dr Okafor", 9, 10, { id: "priya%40example.com:abc", location: "Room 4B" }), ev("Holiday: Grandma's birthday", 0, 24, { allDay: true })],
    tasks: [{ id: "t1", name: "File the Henderson taxes", priority: 1, dueHour: 11 }],
  },
];

function data(extra: Partial<DashboardData> = {}): DashboardData {
  return {
    user: MOCK_USER,
    today: { ...MOCK_TODAY, nowHour: 8 },
    weather: MOCK_WEATHER,
    dayNote: "AI note mentions Henderson and **File the Henderson taxes**",
    tasks,
    agenda,
    replies: [
      {
        id: "m1",
        threadId: "th1",
        from: "Jordan Blake",
        subject: "Re: offer letter",
        snippet: "Can you sign by Friday?",
        note: "Blocking her",
        age: "18h",
        urgency: 1,
        unread: true,
      },
    ],
    waiting: [{ id: "w1", to: "Sam Lee", subject: "Contract follow-up", days: 4, url: "https://mail.google.com/thread", lastId: "m9" }],
    messages,
    comms: true,
    channels: [],
    okConflicts: [
      "conflict|2026-12-10|priya%40example.com:abc@9-10|priya%40example.com:def@9.5-10.5",
      "conflict|2026-12-10|Lunch with Morgan@12-13|Gym with Chris@12-13",
      "conflict|2026-12-10|Somebody else's thing@1-2|Lunch with Morgan@12-13",
    ],
    arc: { from: 6, to: 22 },
    weatherArc: { from: 6, to: 22 },
    sources: { weather: "live", tasks: "live", calendar: "live", email: "live", summary: "live" },
    issues: [],
    googleReconnect: false,
    week,
    ai: true,
    canAddTasks: true,
    clarifyCount: 4,
    doneToday: [{ id: "d1", name: "Email Sam about the lease", at: 10 }],
    connections: {} as DashboardData["connections"],
    allDay: [ev("Holiday: Grandma's birthday", 0, 24, { allDay: true, id: "priya%40example.com:hol" })],
    triage: { m1: { id: "m1", action: "reply", reason: "Answer today", summary: "Taylor wants the deck" } },
    nudges: { w1: { action: "nudge", reason: "Answer today", draft: "Gentle nudge draft text" } },
    ...extra,
  };
}

describe("redactDashboard", () => {
  const out = redactDashboard(data());
  const json = JSON.stringify(out);

  it.each(SECRETS)("drops %s everywhere", (secret) => {
    expect(json).not.toContain(secret);
  });

  it("drops the calendar's address (it rides in event ids)", () => {
    expect(json).not.toContain("example.com");
    expect(json).not.toContain("priya");
  });

  it("drops every link", () => {
    expect(json).not.toMatch(/https?:\/\//);
  });

  it("keeps the one thing's task id but not its name", () => {
    const h = redactDashboard(data({ highlights: { today: { taskId: "t1", name: "Secret plan" }, tomorrow: { taskId: "t2", name: "Other plan" } } })).highlights;
    expect(h).toEqual({ today: { taskId: "t1", name: "Task" }, tomorrow: { taskId: "t2", name: "Task" } });
  });

  it("works on the sample data too", () => {
    const sample = JSON.stringify(redactDashboard(data({ agenda: MOCK_AGENDA, tasks: MOCK_TASKS, replies: MOCK_REPLIES, okConflicts: [] })));
    for (const e of MOCK_AGENDA) expect(sample).not.toContain(`"${e.name}"`);
    for (const t of MOCK_TASKS) expect(sample).not.toContain(`"${t.name}"`);
    for (const r of MOCK_REPLIES) {
      expect(sample).not.toContain(`"${r.from}"`);
      expect(sample).not.toContain(`"${r.subject}"`);
    }
  });

  it("keeps the shape of the day: times, kinds and colors", () => {
    expect(out.agenda.map((e) => [e.start, e.end, e.kind])).toEqual(agenda.map((e) => [e.start, e.end, e.kind]));
    expect(out.agenda[0]).toEqual({ name: EVENT_LABEL, where: "", start: 9, end: 10, kind: "meeting", color: "grape" });
    expect(out.allDay[0]).toMatchObject({ name: "All-day event", allDay: true });
  });

  it("keeps a double booking a conflict and one meeting on two calendars one meeting", () => {
    expect(out.agenda.slice(2).map((e) => e.name)).toEqual(["Busy", "Busy 2", "Busy", "Busy"]);
    const kinds = (list: AgendaEvent[]) => buildAttention({ agenda: list, tasks: [], replies: [], nowHour: 8, todayIso: "2026-12-10" }).map((i) => i.kind);
    expect(kinds(out.agenda)).toEqual(kinds(agenda));
  });

  it("keeps the count, priorities, deadlines, due times and overdue marks of tasks", () => {
    expect(out.tasks).toHaveLength(2);
    expect(out.tasks[0]).toEqual({
      id: "t1",
      name: TASK_LABEL,
      priority: 1,
      meta: "",
      due: "11:00",
      dueHour: 11,
      overdueDays: 2,
      deadline: "2026-12-12",
      durationMinutes: 45,
      isRecurring: true,
      todoistPriority: 1,
      projectColor: "#db4035",
      dueDate: "2026-12-08",
    });
    expect(out.tasks[1].todoistPriority).toBe(4);
  });

  it("keeps each message's channel and age, and the per-channel counts", () => {
    expect(out.messages.map((m) => [m.channel, m.age, m.from])).toEqual([
      ["slack", "2h", "Slack"],
      ["work", "1d", "Work mail"],
    ]);
    expect(channelCounts(out.messages)).toEqual(channelCounts(messages));
    expect(out.messages.every((m) => !m.url && !m.suggestion && m.text === "")).toBe(true);
  });

  it("leaves nothing for triage to put back on a row", () => {
    expect(out.triage).toEqual({});
    expect(out.nudges).toEqual({});
    const rows = attachTriage(fromReplies(out.replies), out.triage);
    expect(rows[0]).toMatchObject({ channel: "personal", text: "", where: "Email" });
    expect(rows[0].suggestion).toBeUndefined();
  });

  it("redacts the week's events and tasks but keeps its counts", () => {
    const day = out.week![0];
    expect(day).toMatchObject({ bookedHours: 2, eventCount: 2, tasksDue: 1, heavy: false });
    expect(day.events!.map((e) => e.name)).toEqual(["Busy", "All-day event"]);
    expect(day.tasks).toEqual([{ id: "t1", name: "Task", priority: 1, dueHour: 11 }]);
  });

  it("keeps the counts the page shows elsewhere", () => {
    expect(out.replies).toHaveLength(1);
    expect(out.waiting).toEqual([{ id: "w1", to: "Someone", subject: "Email", days: 4, url: "", lastId: "m9" }]);
    expect(out.clarifyCount).toBe(4);
    expect(out.doneToday).toEqual([{ id: "d1", name: "Task", at: 10 }]);
    expect(out.weather).toBe(MOCK_WEATHER);
  });

  it("doesn't change the input", () => {
    const input = data();
    const before = JSON.stringify(input);
    redactDashboard(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("redactOkKeys", () => {
  it("rewrites waved-off conflicts to the redacted names and drops anything it can't match", () => {
    const out = redactOkKeys(data().okConflicts, agenda);
    expect(out).toEqual(["conflict|2026-12-10|Busy@9-10|Busy@9.5-10.5", "conflict|2026-12-10|Busy@12-13|Busy 2@12-13"]);
  });

  it("matches the keys the redacted agenda produces", () => {
    const redacted = redactEvents(agenda);
    const keys = buildAttention({ agenda: redacted, tasks: [], replies: [], nowHour: 8, todayIso: "2026-12-10" })
      .map((i) => i.okKey)
      .filter(Boolean);
    for (const k of redactOkKeys(data().okConflicts, agenda)) expect(keys).toContain(k);
  });

  it("drops malformed keys", () => {
    expect(redactOkKeys(["nonsense", "conflict|2026-12-10|no-at-sign|x@1-2"], agenda)).toEqual([]);
  });
});

describe("privateDayNote", () => {
  const today = { ...MOCK_TODAY, nowHour: 9.75 };
  it("counts what's left without naming it", () => {
    expect(privateDayNote({ agenda, tasks, today })).toBe("5 events still ahead and 2 tasks today.");
  });
  it("leaves out events already over, all-day and free ones", () => {
    const list = [ev("A", 7, 8), ev("B", 0, 24, { allDay: true }), ev("C", 11, 12, { free: true }), ev("D", 11, 12)];
    expect(privateDayNote({ agenda: list, tasks: [tasks[0]], today })).toBe("1 event still ahead and 1 task today.");
  });
  it("says so when the day is clear", () => {
    expect(privateDayNote({ agenda: [], tasks: [], today })).toBe("Nothing left on the calendar or the list today.");
    expect(privateDayNote({ agenda: [], tasks, today })).toBe("No more events and 2 tasks today.");
  });
});

describe("healthPrivateSummary", () => {
  const training = (workouts: Array<{ daysAgo: number; date?: string }>, source: TrainingData["source"] = "live"): TrainingData => ({
    source,
    workouts: workouts.map((w, i) => ({ id: String(i), title: "Push day with 140 kg bench", minutes: 50, exercises: [], ...w })),
    lifts: [],
    routines: null,
    weightUnit: "kg",
    syncedAt: null,
    message: null,
  });

  it("counts distinct training days in the last week and the days since the last one", () => {
    const s = healthPrivateSummary(
      training([{ daysAgo: 1, date: "2026-12-09" }, { daysAgo: 1, date: "2026-12-09" }, { daysAgo: 3, date: "2026-12-07" }, { daysAgo: 9, date: "2026-12-01" }]),
      { status: "not_configured", days: {} },
      "2026-12-10",
    );
    expect(s).toEqual({ trainingDays: 2, lastSessionDaysAgo: 1, mealsToday: null, sample: false });
    expect(JSON.stringify(s)).not.toContain("bench");
  });

  it("counts today's meals only when nutrition is connected", () => {
    const day = { date: "2026-12-10", totals: { calories: 900, protein: 60, carbohydrate: 80, fat: 20 }, meals: [
      { id: "1", name: "Oats", meal: "breakfast", description: "", totals: { calories: 400, protein: 20, carbohydrate: 60, fat: 8 } },
      { id: "2", name: "Chicken", meal: "lunch", description: "", totals: { calories: 500, protein: 40, carbohydrate: 20, fat: 12 } },
    ] };
    const s = healthPrivateSummary(training([], "sample"), { status: "connected", days: { "2026-12-10": day } }, "2026-12-10");
    expect(s).toEqual({ trainingDays: 0, lastSessionDaysAgo: null, mealsToday: 2, sample: true });
    expect(healthPrivateSummary(training([]), { status: "connected", days: {} }, "2026-12-10").mealsToday).toBe(0);
  });
});

describe("privacyRequested", () => {
  const cookie = (v: object) => `other=1; dashboard_prefs=${encodeURIComponent(JSON.stringify(v))}; x=y`;
  it("reads the prefs cookie", () => {
    expect(privacyRequested({ cookie: cookie({ privacy: "on" }), referer: null })).toBe(true);
    expect(privacyRequested({ cookie: cookie({ privacy: "off" }), referer: null })).toBe(false);
    expect(privacyRequested({ cookie: cookie({ theme: "dark" }), referer: null })).toBe(false);
    expect(privacyRequested({ cookie: null, referer: null })).toBe(false);
    expect(privacyRequested({ cookie: "dashboard_prefs=%7Bbroken", referer: null })).toBe(false);
  });
  it("lets the page's own ?privacy= win, like the page does", () => {
    expect(privacyRequested({ cookie: null, referer: "http://localhost:3000/?privacy=on" })).toBe(true);
    expect(privacyRequested({ cookie: cookie({ privacy: "on" }), referer: "http://localhost:3000/?privacy=off" })).toBe(false);
    expect(privacyRequested({ cookie: cookie({ privacy: "on" }), referer: "not a url" })).toBe(true);
  });
});

describe("privacy setting", () => {
  it("defaults to off, reads ?privacy= and the cookie, and the query wins", () => {
    expect(DEFAULT_SETTINGS.privacy).toBe("off");
    expect(parseSettings({ privacy: "on" }).privacy).toBe("on");
    expect(parseSettings({ privacy: "maybe" }).privacy).toBe("off");
    expect(readStoredSettings(JSON.stringify({ privacy: "on" })).privacy).toBe("on");
    expect(readStoredSettings(JSON.stringify({ privacy: "yes" })).privacy).toBeUndefined();
    expect(parseSettings({}, { privacy: "on" }).privacy).toBe("on");
    expect(parseSettings({ privacy: "off" }, { privacy: "on" }).privacy).toBe("off");
  });
});
