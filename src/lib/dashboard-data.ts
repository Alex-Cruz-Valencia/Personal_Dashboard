/**
 * Assembles one `DashboardData` from whatever sources are configured. A configured
 * source that fails is never quiet: every failed read becomes a `SourceIssue`
 * (what's missing, why, how to fix it) that the page shows and the server logs.
 */

import "server-only";
import { getDaySummary } from "./anthropic/summary";
import { sampleClarifyItems } from "./clarify-sample";
import { config, features, forceMock, isDemoMode } from "./config";
import { deterministicDayNote, WIND_DOWN_HOUR } from "./day-note";
import type { NoteStyle } from "./settings";
import { readOkConflicts } from "./conflict-ok-store";
import { mergeAgendas } from "./calendar-merge";
import { getSchoolCalendar, getSchoolMail, getSlackMessages, getWorkCalendar, getWorkMail, type ExtraCalendar } from "./composio/data";
import { allDayEvents as allDayFrom, getAgenda, getAllDayEvents, timedEvents, weekFromEvents } from "./google/calendar";
import type { Message } from "./messages";
import { getReplies, getTodoCount, getWaiting } from "./google/gmail";
import { messageTriageInputs, storedTriage } from "./llm/background-triage";
import { GoogleAuthError } from "./google/oauth";
import { classifyError, logLine, type IssueService, type SourceIssue } from "./source-issues";
import { resolveLocation, type LocationOverride } from "./location";
import {
  MOCK_AGENDA,
  MOCK_ARC,
  MOCK_DAY_NOTE,
  MOCK_REPLIES,
  MOCK_TASKS,
  MOCK_TODAY,
  MOCK_USER,
  MOCK_WEATHER,
} from "./mock-data";
import { getInboxTasks, getTasks, getWeekTasks } from "./tasks/todoist";
import { addDays, buildWeek, fetchWeekAgendas } from "./week";
import { decimalHourInZone, isoDateInZone } from "./time";
import type {
  AgendaEvent,
  DashboardData,
  Reply,
  SourceStatus,
  Task,
  TodayInfo,
  Waiting,
  Weather,
} from "./types";
import { reverseGeocode } from "./weather/geocode";
import { getWeather } from "./weather/open-meteo";

interface Settled<T> {
  value: T;
  live: boolean;
  /** The failure was a dead Google connection, not an outage. */
  authExpired?: boolean;
}

/** Collects every failed read for one render; each one is logged (in production too). */
function issueLog() {
  const issues: SourceIssue[] = [];
  const record = (service: IssueService, what: string, err: unknown) => {
    const issue = classifyError(service, what, err);
    issues.push(issue);
    console.error(logLine(issue));
  };
  /** A read whose failure leaves `fallback` in place, but is recorded, never swallowed. */
  const soft = <T,>(service: IssueService, what: string, run: Promise<T>, fallback: T): Promise<T> =>
    run.catch((err: unknown) => {
      record(service, what, err);
      return fallback;
    });
  return { issues, record, soft };
}

async function settle<T>(
  log: ReturnType<typeof issueLog>,
  service: IssueService,
  what: string,
  run: () => Promise<T>,
  fallback: T,
): Promise<Settled<T>> {
  try {
    return { value: await run(), live: true };
  } catch (err) {
    log.record(service, what, err);
    return { value: fallback, live: false, authExpired: err instanceof GoogleAuthError };
  }
}

/** "America/New_York" → "New York"; a last-resort label when geocoding fails. */
function timezoneCity(tz: string): string | null {
  const seg = tz.split("/").pop();
  return seg ? seg.replace(/_/g, " ") : null;
}

function realToday(timezone: string): TodayInfo {
  const now = new Date();
  return {
    iso: isoDateInZone(now, timezone),
    nowHour: decimalHourInZone(now, timezone),
    timezone,
  };
}

export interface DayWindow {
  dayStart: number;
  dayEnd: number;
  /** Independent of `dayStart` — see `DashboardSettings.weatherStart`. */
  weatherStart: number;
}

/** Presentation choices that change what's computed, not just how it's drawn. */
export interface NotePrefs {
  noteStyle?: NoteStyle;
  use24?: boolean;
  /** settings.windDown — after it, the note never points at work. */
  windDown?: number;
}

export async function getDashboardData(
  locationOverride?: LocationOverride,
  window: DayWindow = {
    dayStart: config.arcFrom,
    dayEnd: config.arcTo,
    weatherStart: config.arcFrom,
  },
  prefs: NotePrefs = {},
): Promise<DashboardData> {
  const windDown = prefs.windDown ?? WIND_DOWN_HOUR;
  const noteOpts = { style: prefs.noteStyle, dayEnd: window.dayEnd, windDown, use24: prefs.use24 };
  const arc = { from: window.dayStart, to: window.dayEnd };
  const weatherArc = { from: window.weatherStart, to: window.dayEnd };

  // Pure reference-reproduction mode: nothing configured, or explicitly forced.
  if (forceMock || isDemoMode) {
    return {
      user: MOCK_USER,
      today: MOCK_TODAY,
      weather: MOCK_WEATHER,
      dayNote: MOCK_DAY_NOTE,
      tasks: MOCK_TASKS,
      agenda: MOCK_AGENDA,
      replies: MOCK_REPLIES,
      waiting: [],
      messages: [],
      comms: false,
      okConflicts: [],
      arc: MOCK_ARC,
      weatherArc: MOCK_ARC,
      googleReconnect: false,
      week: null,
      ai: false,
      canAddTasks: false,
      // Clarify has sample items in demo mode, so the faint word shows and the flow can be tried.
      clarifyCount: sampleClarifyItems().length,
      allDay: [],
      triage: {},
      nudges: {},
      issues: [],
      sources: {
        weather: "off",
        tasks: "off",
        calendar: "off",
        email: "off",
        summary: "off",
      },
    };
  }

  const location = await resolveLocation(locationOverride);
  const today = realToday(location.timezone);
  const user = { name: config.userName ?? MOCK_USER.name };
  const log = issueLog();
  const { soft } = log;

  // The week strip reads the next six days on its own, in parallel. A failure there
  // blanks only the strip, and is reported like any other.
  const laterAgendas = features.google
    ? soft("google", "Week ahead events", fetchWeekAgendas(today.iso, location.timezone), null)
    : Promise.resolve(null);
  const weekTasks = features.todoist
    ? soft("todoist", "Week ahead tasks", getWeekTasks(location.timezone), null)
    : Promise.resolve(null);
  const allDayEvents = features.google
    ? soft("google", "All-day events", getAllDayEvents(today.iso, location.timezone), [] as AgendaEvent[])
    : Promise.resolve([] as AgendaEvent[]);

  // Work and school, through Composio: Slack, two inboxes, two calendars. Each channel fails
  // on its own and says so; the rest still show.
  const composioMessages: Promise<Message[]> = features.composio
    ? Promise.all([
        soft("composio", "Slack messages", getSlackMessages(), [] as Message[]),
        soft("composio", "Work mail", getWorkMail(), [] as Message[]),
        soft("composio", "School mail", getSchoolMail(), [] as Message[]),
      ]).then((lists) => lists.flat())
    : Promise.resolve([]);
  const lastDay = addDays(today.iso, 6);
  const extraCalendars: Promise<ExtraCalendar[]> = features.composio
    ? Promise.all([
        soft("composio", "Work calendar", getWorkCalendar(today.iso, lastDay, location.timezone), null),
        soft("composio", "School calendar", getSchoolCalendar(today.iso, lastDay, location.timezone), null),
      ]).then((cals) => cals.filter((c): c is ExtraCalendar => c !== null))
    : Promise.resolve([]);

  // Sent mail nobody has answered.
  const waiting: Promise<Waiting[]> = features.google ? soft("google", "Waiting on others", getWaiting(), []) : Promise.resolve([]);

  // "It's fine" from any device; a store that can't be read shows the warnings again.
  const okConflicts = features.google
    ? soft("store", "Conflicts marked fine on other devices", readOkConflicts(today.iso), [] as string[])
    : Promise.resolve([] as string[]);

  // The count on the Clarify button; a source that fails isn't counted, and says so.
  const clarifyCounts = Promise.all([
    features.todoist ? soft("todoist", "Clarify (Inbox tasks)", getInboxTasks(location.timezone).then((t) => t.length), null) : null,
    features.google ? soft("google", "Clarify (to-do emails)", getTodoCount(), null) : null,
  ]);

  const [weather, tasks, agenda, replies, geocoded]: [
    Settled<Weather>,
    Settled<Task[]>,
    Settled<AgendaEvent[]>,
    Settled<Reply[]>,
    string | null,
  ] = await Promise.all([
    features.weather
      ? settle(log, "weather", "Weather", () => getWeather(location, weatherArc), MOCK_WEATHER)
      : Promise.resolve({ value: MOCK_WEATHER, live: false }),
    features.todoist
      ? settle(log, "todoist", "Today's tasks", () => getTasks(today.iso, location.timezone), MOCK_TASKS)
      : Promise.resolve({ value: MOCK_TASKS, live: false }),
    features.google
      ? settle(log, "google", "Today's calendar", () => getAgenda(today.iso, location.timezone), MOCK_AGENDA)
      : Promise.resolve({ value: MOCK_AGENDA, live: false }),
    features.google
      ? settle(log, "google", "Emails", getReplies, MOCK_REPLIES)
      : Promise.resolve({ value: MOCK_REPLIES, live: false }),
    location.label
      ? Promise.resolve(location.label)
      : reverseGeocode(location.latitude, location.longitude),
  ]);

  // Work and school events join the dashboard's own calendar, each meeting once. Only onto a
  // live agenda: never mixed into sample events.
  const extras = agenda.live ? await extraCalendars : [];
  const sourced = (c: ExtraCalendar) => c.events.map((event) => ({ calendarColor: c.color, event }));
  if (extras.length) {
    agenda.value = mergeAgendas(agenda.value, ...extras.map((c) => timedEvents(sourced(c), today.iso, location.timezone)));
  }
  const allDay = agenda.live
    ? mergeAgendas(await allDayEvents, ...extras.map((c) => allDayFrom(sourced(c), today.iso)))
    : [];
  const laterDays = [1, 2, 3, 4, 5, 6].map((n) => addDays(today.iso, n));
  const extraWeek = extras.map((c) => weekFromEvents([{ calendarColor: c.color, events: c.events }], laterDays, location.timezone));
  const laterOwn = await laterAgendas;
  const laterMerged = laterOwn && extraWeek.length
    ? laterOwn.map((day, d) => (day ? mergeAgendas(day, ...extraWeek.map((w) => w[d])) : day))
    : laterOwn;

  const week =
    features.google || features.todoist
      ? buildWeek({
          todayIso: today.iso,
          todayAgenda: agenda.live ? [...allDay, ...agenda.value] : null,
          laterAgendas: laterMerged,
          weekTasks: await weekTasks,
          todayTasks: tasks.live
            ? tasks.value
                .filter((t) => !t.overdueDays)
                .map((t) => ({ id: t.id, name: t.name, priority: t.priority, dueHour: t.dueHour }))
            : null,
        })
      : null;

  // After wind-down the note is a fixed line — no AI call (it would point
  // at work).
  const summary = features.anthropic && today.nowHour < windDown
    ? await settle(
        log,
        "ai",
        "Day note",
        () =>
          getDaySummary({
            userName: user.name,
            nowHour: today.nowHour,
            weather: weather.value,
            tasks: tasks.value,
            agenda: agenda.value,
            style: prefs.noteStyle,
          }),
        deterministicDayNote(today.nowHour, tasks.value, agenda.value, noteOpts),
      )
    : {
        value: deterministicDayNote(today.nowHour, tasks.value, agenda.value, noteOpts),
        live: false,
      };

  // `live` when the source answered; `mock` when a *configured* source failed
  // (worth flagging); `off` when nothing is wired up for that slice.
  const slice = (live: boolean, configured: boolean): SourceStatus[keyof SourceStatus] =>
    live ? "live" : configured ? "mock" : "off";

  const sources: SourceStatus = {
    weather: slice(weather.live, features.weather),
    tasks: slice(tasks.live, features.todoist),
    calendar: slice(agenda.live, features.google),
    email: slice(replies.live, features.google),
    summary: slice(summary.live, features.anthropic),
  };

  // The weather card's place label: reverse-geocoded name → the timezone's
  // city → whatever the source already had (mock has one, a live fetch doesn't).
  const place =
    geocoded ?? timezoneCity(location.timezone) ?? weather.value.place;

  const counted = (await clarifyCounts).filter((n) => n !== null);
  const waitingLive = replies.live ? await waiting : [];
  // Triage already done in the background; no model call here (see page.tsx for the rest).
  const noTriage = { triage: {}, nudges: {} };
  const messages = await composioMessages;
  const { triage, nudges } = replies.live || messages.length
    ? await soft(
        "store",
        "Email triage suggestions",
        storedTriage(replies.live ? replies.value : [], waitingLive, messageTriageInputs(messages)),
        noTriage,
      )
    : noTriage;

  return {
    user,
    today,
    weather: { ...weather.value, place },
    dayNote: summary.value,
    tasks: tasks.value,
    agenda: agenda.value,
    replies: replies.value,
    // No sample data stands in for it; a failure is in `issues`.
    waiting: waitingLive,
    messages,
    comms: features.composio,
    okConflicts: await okConflicts,
    arc,
    weatherArc,
    sources,
    googleReconnect: features.google && Boolean(agenda.authExpired || replies.authExpired),
    week,
    ai: features.llm && features.google,
    canAddTasks: features.todoist,
    clarifyCount: counted.length ? counted.reduce((a, b) => a + b, 0) : null,
    allDay,
    triage,
    nudges,
    issues: log.issues,
  };
}
