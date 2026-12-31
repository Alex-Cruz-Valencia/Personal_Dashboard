/**
 * Assembles one `DashboardData` from whatever sources are configured. A configured
 * source that fails is never quiet: every failed read becomes a `SourceIssue`
 * (what's missing, why, how to fix it) that the page shows and the server logs.
 */

import { APP_VERSION } from "./app-version";
import "server-only";
import { getDaySummary } from "./anthropic/summary";
import { sampleClarifyItems } from "./clarify-sample";
import { config, features, forceMock, isDemoMode } from "./config";
import { LastGood, lastGoodScope, withLastGood } from "./last-good";
import { syncKeys } from "./keys/store";
import { recordLoad } from "./connection-record";
import { buildConnections, connectionsHealth, issueConnection, mcpStatus, versionInfo, type ConnectionKey, type ConnectionsView, type McpCall } from "./connections";
import { readMcpLastCall, storeKind as mcpStoreKind } from "./mcp/last-call";
import { oauthConfig, readGrant } from "./mcp/oauth-store";
import { deterministicDayNote, WIND_DOWN_HOUR } from "./day-note";
import type { NoteStyle } from "./settings";
import { readOkConflicts } from "./conflict-ok-store";
import { EMPTY_SHARED, type SharedSnapshot } from "./shared-state";
import { readShared } from "./shared-state-store";
import { readDeferrals } from "./deferral-store";
import { attachDeferrals, type Deferrals } from "./deferrals";
import { NO_HIGHLIGHTS } from "./highlight";
import { readHighlights } from "./highlight-store";
import { mergeDays } from "./calendar-merge";
import { getAccountTodo, getSchoolCalendar, getSchoolMail, getSlackMessages, getWorkCalendar, getWorkMail, type ExtraCalendar } from "./composio/data";
import { countInTray } from "./notion/data";
import { allDayEvents as allDayFrom, getAgenda, getAllDayEvents, timedEvents, weekFromEvents, type GCalEvent } from "./google/calendar";
import { icalLinks, readIcalLink } from "./ical/feed";
import { linkLabel } from "./ical/link";
import type { EventColor } from "./event-colors";
import { readChannels, type Channel, type Message } from "./messages";
import { getReplies, getTodoCount, getWaiting } from "./google/gmail";
import { messageTriageInputs, storedTriage } from "./llm/background-triage";
import { GoogleAuthError } from "./google/oauth";
import { endingLine, signInAge } from "./google/sign-in-help";
import { readGoogleConnectedAt } from "./google/tokens";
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
import { getDeadlineTasks, getDoneToday, getInboxTasks, getTasks, getWeekTasks } from "./tasks/todoist";
import { SAMPLE_DONE_TODAY } from "./done-today";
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

/** Any calendar joined onto the dashboard's own: Composio's work/school ones, or a calendar link. */
interface LinkCalendar {
  color?: EventColor;
  events: GCalEvent[];
}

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

/** Each slice's last live read, in this instance's memory only (`lib/last-good.ts`). */
const lastGood = new LastGood();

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
/** The quiet "Google sign-in ends tomorrow" line while a Testing-mode sign-in has under a day left. */
async function googleEnding(timezone: string): Promise<string | null> {
  const now = Date.now();
  // A store that can't be read already shows up through the Google reads themselves.
  const connectedAt = await readGoogleConnectedAt().catch(() => null);
  const age = signInAge(connectedAt, now, config.google.published);
  return age.state === "ending" ? endingLine(age.endsAt, now, timezone) : null;
}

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
  /** Connections turned off in this browser: never read, so no calls and no errors from them. */
  off?: readonly ConnectionKey[];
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
  // A key another server saved in Settings → Connections (at most one version read a minute).
  await syncKeys();
  const windDown = prefs.windDown ?? WIND_DOWN_HOUR;
  const noteOpts = { style: prefs.noteStyle, dayEnd: window.dayEnd, windDown, use24: prefs.use24 };
  const arc = { from: window.dayStart, to: window.dayEnd };
  const weatherArc = { from: window.weatherStart, to: window.dayEnd };

  // Pure reference-reproduction mode: nothing configured, or explicitly forced.
  if (forceMock || isDemoMode()) {
    return {
      demo: process.env.VERCEL ? "hosted" : "local",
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
      channels: [],
      okConflicts: [],
      arc: MOCK_ARC,
      weatherArc: MOCK_ARC,
      googleReconnect: false,
      week: null,
      ai: false,
      canAddTasks: false,
      // Clarify has sample items in demo mode, so the faint word shows and the flow can be tried.
      clarifyCount: sampleClarifyItems().length,
      doneToday: SAMPLE_DONE_TODAY,
      connections: connectionsView([], [], null),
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

  // What this load reads: set up on the deployment, and not turned off in this browser.
  const off = new Set(prefs.off ?? []);
  const use = {
    todoist: features.todoist && !off.has("todoist"),
    calendar: features.google && !off.has("calendar"),
    ical: features.ical && !off.has("ical"),
    gmail: features.google && !off.has("gmail"),
    slack: features.composio && Boolean(config.composio.slack) && !off.has("slack"),
    workMail: features.composio && Boolean(config.composio.workMail) && !off.has("workMail"),
    schoolMail: features.composio && Boolean(config.composio.schoolMail) && !off.has("schoolMail"),
    workCalendar: features.composio && Boolean(config.composio.workCalendar) && !off.has("workCalendar"),
    schoolCalendar: features.composio && Boolean(config.composio.schoolCalendar) && !off.has("schoolCalendar"),
    weather: features.weather && !off.has("weather"),
    ai: features.llm && !off.has("ai"),
  };
  const comms = use.slack || use.workMail || use.schoolMail;
  // A calendar of some kind: Google's (editable) or a calendar link (read-only).
  const anyCalendar = use.calendar || use.ical;

  const location = await resolveLocation(locationOverride);
  const today = realToday(location.timezone);
  const user = { name: config.userName ?? "" };
  const log = issueLog();
  const { soft } = log;
  // When Claude last used the dashboard's MCP; only worth a read when it's set up.
  const chatOn = Boolean(oauthConfig());
  const mcpLast: Promise<McpCall | null> = config.mcp.token || config.mcp.readToken || chatOn ? soft("store", "MCP last used", readMcpLastCall(), null) : Promise.resolve(null);
  const chatGrant = chatOn ? soft("store", "Claude chat sign-in", readGrant(), null) : Promise.resolve(null);

  // The week strip reads the next six days on its own, in parallel. A failure there
  // blanks only the strip, and is reported like any other.
  const laterAgendas = use.calendar
    ? soft("google", "Week ahead events", fetchWeekAgendas(today.iso, location.timezone), null)
    : Promise.resolve(null);
  // Deadlines close at hand, for "at risk": most have no due date, so today's list misses them.
  const deadlineTasks: Promise<Task[] | null> = use.todoist
    ? soft("todoist", "Upcoming deadlines", getDeadlineTasks(today.iso, location.timezone), null)
    : Promise.resolve(null);
  const weekTasks = use.todoist
    ? soft("todoist", "Week ahead tasks", getWeekTasks(location.timezone), null)
    : Promise.resolve(null);
  const allDayEvents = use.calendar
    ? soft("google", "All-day events", getAllDayEvents(today.iso, location.timezone), [] as AgendaEvent[])
    : Promise.resolve([] as AgendaEvent[]);

  // Work and school, through Composio: Slack, two inboxes, two calendars. Each channel fails
  // on its own and says so; the rest still show.
  // `null` means the read failed: that channel isn't shown as clear when it's only unknown.
  const channelRead = (what: string, run: Promise<Message[]>) => soft("composio", what, run, null);
  const composioLists: Promise<(Message[] | null)[]> = comms
    ? Promise.all([
        use.slack ? channelRead("Slack messages", getSlackMessages()) : null,
        use.workMail ? channelRead("Work mail", getWorkMail()) : null,
        use.schoolMail ? channelRead("School mail", getSchoolMail()) : null,
      ])
    : Promise.resolve([]);
  const composioMessages: Promise<Message[]> = composioLists.then((lists) => lists.flatMap((l) => l ?? []));
  const lastDay = addDays(today.iso, 6);
  const composioCalendars: Promise<ExtraCalendar[]> =
    use.workCalendar || use.schoolCalendar
      ? Promise.all([
          use.workCalendar ? soft("composio", "Work calendar", getWorkCalendar(today.iso, lastDay, location.timezone), null) : null,
          use.schoolCalendar ? soft("composio", "School calendar", getSchoolCalendar(today.iso, lastDay, location.timezone), null) : null,
        ]).then((cals) => cals.filter((c): c is ExtraCalendar => c !== null))
      : Promise.resolve([]);
  // Calendar links (ICAL_URLS): read-only, each failing on its own under a label, never its address.
  // `null` when every link failed, so a calendar made only of links reads as down, not empty.
  const links = use.ical ? icalLinks() : [];
  const linkCalendars: Promise<LinkCalendar[] | null> = links.length
    ? Promise.all(
        links.map((url, i) => soft("ical", linkLabel(i, links.length), readIcalLink(url, today.iso, lastDay, location.timezone).then((events) => ({ events })), null)),
      ).then((cals) => {
        const read = cals.filter((c): c is LinkCalendar => c !== null);
        return read.length ? read : null;
      })
    : Promise.resolve([]);
  const extraCalendars: Promise<LinkCalendar[]> = Promise.all([composioCalendars, linkCalendars]).then(([a, b]) => [...a, ...(b ?? [])]);

  // Sent mail nobody has answered.
  const waiting: Promise<Waiting[]> = use.gmail ? soft("google", "Waiting on others", getWaiting(), []) : Promise.resolve([]);

  // "It's fine" from any device; a store that can't be read shows the warnings again.
  const okConflicts = anyCalendar
    ? soft("store", "Conflicts marked fine on other devices", readOkConflicts(today.iso), [] as string[])
    : Promise.resolve([] as string[]);

  // Rows marked read or made into tasks, hidden banners, review "Later"s… from any device. A store
  // that can't be read leaves this browser's own copy in charge (and says so in `issues`).
  const shared: Promise<SharedSnapshot> =
    features.google || features.composio || features.todoist
      ? soft("store", "Hidden rows and prompts from other devices", readShared(), EMPTY_SHARED)
      : Promise.resolve(EMPTY_SHARED);

  // How often each task was pushed back (counts only); a store that can't be read shows none.
  const deferrals = use.todoist
    ? soft("store", "Task move counts", readDeferrals(today.iso), {} as Deferrals)
    : Promise.resolve({} as Deferrals);

  // "N done today" and the night review's opening; a failed read just leaves them out.
  const doneToday = use.todoist ? soft("todoist", "Tasks done today", getDoneToday(today.iso, location.timezone), null) : Promise.resolve(null);

  // The day's one thing, picked on any device; a store that can't be read shows none (and says so).
  const highlights = use.todoist
    ? soft("store", "Today's one thing", readHighlights(today.iso), NO_HIGHLIGHTS)
    : Promise.resolve(NO_HIGHLIGHTS);
  // The count on the Clarify button; a source that fails isn't counted, and says so.
  const clarifyCounts = Promise.all([
    use.todoist ? soft("todoist", "Clarify (Inbox tasks)", getInboxTasks(location.timezone).then((t) => t.length), null) : null,
    use.gmail ? soft("google", "Clarify (to-do emails)", getTodoCount(), null) : null,
    // Work and school to-do mail and Notion notes are in the queue too, so the count says so.
    use.workMail ? soft("composio", "Clarify (work to-do emails)", getAccountTodo("work").then((t) => t.length), null) : null,
    use.schoolMail ? soft("composio", "Clarify (school to-do emails)", getAccountTodo("school").then((t) => t.length), null) : null,
    features.notion ? soft("notion", "Clarify (Notion in-tray)", countInTray(), null) : null,
  ]);

  const [weather, tasks, agenda, replies, geocoded]: [
    Settled<Weather>,
    Settled<Task[]>,
    Settled<AgendaEvent[]>,
    Settled<Reply[]>,
    string | null,
  ] = await Promise.all([
    use.weather
      ? settle(log, "weather", "Weather", () => getWeather(location, weatherArc), MOCK_WEATHER)
      : Promise.resolve({ value: MOCK_WEATHER, live: false }),
    use.todoist
      ? settle(log, "todoist", "Today's tasks", () => getTasks(today.iso, location.timezone), MOCK_TASKS)
      : Promise.resolve({ value: [] as Task[], live: false }),
    use.calendar
      ? settle(log, "google", "Today's calendar", () => getAgenda(today.iso, location.timezone), MOCK_AGENDA)
      : use.ical
        ? // Only calendar links: they are the whole calendar, joined below like any other extra one.
          linkCalendars.then((cals) => ({ value: [] as AgendaEvent[], live: cals !== null }))
        : Promise.resolve({ value: [] as AgendaEvent[], live: false }),
    use.gmail
      ? settle(log, "google", "Emails", getReplies, MOCK_REPLIES)
      : Promise.resolve({ value: [] as Reply[], live: false }),
    location.label
      ? Promise.resolve(location.label)
      : reverseGeocode(location.latitude, location.longitude),
  ]);

  // A service that isn't set up reads as nothing, never as sample rows (only the demo has those).

  // A read that failed now but answered within the last few hours keeps its rows, labeled
  // "As of …" on the card. The slice stays `mock`, so nothing that needs live data (conflicts,
  // alerts, edits, AI, the MCP) treats them as current, and the issue is still listed.
  const scope = lastGoodScope(today.iso, location.timezone);
  const readAt = Date.now();
  const keptTasks = use.todoist ? withLastGood(lastGood, "tasks", scope, tasks, readAt) : null;

  // Work and school events join the dashboard's own calendar, each meeting once. Only onto a
  // live agenda: never mixed into sample events.
  const extras = agenda.live ? await extraCalendars : [];
  const sourced = (c: LinkCalendar) => c.events.map((event) => ({ calendarColor: c.color, event }));
  // All seven days are joined together, so a meeting moved to another day leaves its old one.
  const laterDays = [1, 2, 3, 4, 5, 6].map((n) => addDays(today.iso, n));
  const extraWeek = extras.map((c) => weekFromEvents([{ calendarColor: c.color, events: c.events }], laterDays, location.timezone));
  // With only calendar links there's no Google week to join them onto: start from empty days.
  const laterOwn = use.calendar ? await laterAgendas : agenda.live ? laterDays.map(() => [] as AgendaEvent[]) : null;
  const withExtras = (own: AgendaEvent[], extraToday: AgendaEvent[][]) =>
    mergeDays([own, ...(laterOwn ?? laterDays.map(() => null))], extraToday.map((list, i) => [list, ...extraWeek[i]]));
  const timedDays = withExtras(agenda.value, extras.map((c) => timedEvents(sourced(c), today.iso, location.timezone)));
  agenda.value = timedDays[0] ?? [];
  // Kept after the merge, so a fallback shows work and school events too.
  const keptAgenda = use.calendar ? withLastGood(lastGood, "calendar", scope, agenda, readAt) : null;
  const allDay = agenda.live
    ? withExtras(await allDayEvents, extras.map((c) => allDayFrom(sourced(c), today.iso, location.timezone)))[0] ?? []
    : [];
  const laterMerged = laterOwn && timedDays.slice(1);

  const week =
    anyCalendar || use.todoist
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

  // The note points at the pick when there is one (read alongside everything above).
  const picked = (await highlights).today;
  const notePick = { ...noteOpts, highlight: picked };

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
            highlight: picked && tasks.value.some((t) => t.id === picked.taskId) ? picked.name : undefined,
          }),
        deterministicDayNote(today.nowHour, tasks.value, agenda.value, notePick),
      )
    : {
        value: deterministicDayNote(today.nowHour, tasks.value, agenda.value, notePick),
        live: false,
      };

  // `live` when the source answered; `mock` when a *configured* source failed
  // (worth flagging); `off` when nothing is wired up for that slice.
  const slice = (live: boolean, configured: boolean): SourceStatus[keyof SourceStatus] =>
    live ? "live" : configured ? "mock" : "off";

  const sources: SourceStatus = {
    weather: slice(weather.live, use.weather),
    tasks: slice(tasks.live, use.todoist),
    calendar: slice(agenda.live, anyCalendar),
    email: slice(replies.live, use.gmail),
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
  const [slackList, workList, schoolList] = await composioLists;
  const channels: Channel[] = readChannels({
    slack: Boolean(slackList),
    work: Boolean(workList),
    school: Boolean(schoolList),
    personal: replies.live && use.gmail,
  });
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
    tasks: attachDeferrals(keptTasks ? keptTasks.value : tasks.value, await deferrals),
    deadlineTasks: tasks.live ? await deadlineTasks : null,
    agenda: keptAgenda ? keptAgenda.value : agenda.value,
    asOf: keptTasks || keptAgenda ? { tasks: keptTasks?.at, calendar: keptAgenda?.at } : undefined,
    replies: replies.value,
    // No sample data stands in for it; a failure is in `issues`.
    waiting: waitingLive,
    messages,
    comms,
    channels,
    okConflicts: await okConflicts,
    shared: await shared,
    highlights: await highlights,
    arc,
    weatherArc,
    sources,
    googleReconnect: (use.calendar || use.gmail) && Boolean(agenda.authExpired || replies.authExpired),
    // Calendar links are read-only: only Google's calendar can take a drop or an edit.
    calendarWritable: use.calendar && agenda.live,
    googleCalendar: use.calendar,
    googleEnding: (use.calendar || use.gmail) && !(agenda.authExpired || replies.authExpired) ? await googleEnding(location.timezone) : null,
    week,
    ai: use.ai && features.google,
    canAddTasks: use.todoist,
    clarifyCount: counted.length ? counted.reduce((a, b) => a + b, 0) : null,
    doneToday: await doneToday,
    allDay,
    triage,
    nudges,
    issues: log.issues,
    connections: recorded(connectionsView(log.issues, prefs.off ?? [], await mcpLast, await chatGrant)),
  };
}

/** Remember what this load read, for Settings → Connections ("Read 4 min ago"). */
function recorded(view: ConnectionsView): ConnectionsView {
  recordLoad(view.list);
  return view;
}

/** What each connection is doing on this load, for the Connections window. */
function connectionsView(issues: SourceIssue[], off: readonly ConnectionKey[], last: McpCall | null, grant: { createdAt: number } | null = null): ConnectionsView {
  const configured: Record<ConnectionKey, boolean> = {
    todoist: features.todoist,
    calendar: features.google,
    ical: features.ical,
    gmail: features.google,
    slack: features.composio && Boolean(config.composio.slack),
    workMail: features.composio && Boolean(config.composio.workMail),
    schoolMail: features.composio && Boolean(config.composio.schoolMail),
    workCalendar: features.composio && Boolean(config.composio.workCalendar),
    schoolCalendar: features.composio && Boolean(config.composio.schoolCalendar),
    weather: features.weather,
    ai: features.llm,
  };
  const list = buildConnections({ configured, off, issues });
  const storeIssue = issues.find((i) => issueConnection(i) === "storage");
  return {
    list,
    health: connectionsHealth(list, issues),
    mcp: mcpStatus({
      token: Boolean(config.mcp.token),
      readToken: Boolean(config.mcp.readToken),
      remote: config.mcp.remote,
      onVercel: Boolean(process.env.VERCEL),
      writes: config.mcp.writes,
      last,
      now: Date.now(),
      chat: { configured: Boolean(oauthConfig()), since: grant?.createdAt ?? null },
    }),
    storage: { kind: mcpStoreKind(), problem: storeIssue ? `${storeIssue.what}: ${storeIssue.reason}` : null },
    version: versionInfo(process.env, APP_VERSION),
  };
}
