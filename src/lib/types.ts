import type { DoneTask } from "./done-today";
import type { ConnectionsView } from "./connections";
import type { Channel, Message } from "./messages";
import type { SourceIssue } from "./source-issues";
import type { EventColor } from "./event-colors";
import type { Highlights } from "./highlight";
import type { SharedSnapshot } from "./shared-state";
import type { MessageClass } from "./message-class";
/**
 * Domain model for the Morning Dashboard.
 *
 * Every card renders from these types. The mock dataset in `mock-data.ts`
 * and each live integration (`weather/`, `tasks/`, `google/`, `anthropic/`)
 * produce the exact same shapes, so components never know or care where a
 * value came from.
 *
 * Times are **decimal hours in the viewer's local day**: 9.5 === 9:30am.
 * The day arc positions everything on that scale.
 */

/** 1 = urgent, 2 = normal, 3 = someday. Matches the task-list priority ramp. */
export type Priority = 1 | 2 | 3;

/** Drives the calendar color language across the arc and agenda. */
export type EventKind = "meeting" | "focus" | "personal";

/** 1 = blocking someone, 2 = needs an answer, 3 = can wait. */
export type Urgency = 1 | 2 | 3;

export interface UserInfo {
  /** First name, used in the greeting. */
  name: string;
}

export interface TodayInfo {
  /** ISO date (YYYY-MM-DD) for the day being shown. */
  iso: string;
  /** Current time as a decimal hour (8.2 === 8:12am). */
  nowHour: number;
  /** IANA zone the dashboard is showing, so the live clock matches the server's day. */
  timezone: string;
  /** Set by a `?now=` / `?part=` preview: the calendar holds at `nowHour` instead of following the clock. */
  preview?: boolean;
}

/** What the sky is doing right now; drives the weather card's ambient scene. */
export interface Sky {
  /** "partly": some cloud, but the stars (or sun) still show. "cloudy" is overcast. */
  kind: "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "storm" | "snow";
  /** Current wind, mph. */
  windMph: number;
}

/** One hourly reading on the weather card's temperature curve. */
export interface HourlyTemp {
  /** Decimal hour of the local day (6 … 22 across the arc window). */
  h: number;
  /** Temperature, rounded °F. */
  t: number;
  /** The one thing worth knowing at that hour, e.g. "Fog thinning", "UV 8". */
  note: string;
}

export interface Weather {
  tempNow: number;
  /** Short human phrase, e.g. "Coastal fog, clearing by ten". */
  condition: string;
  /** Where the forecast is for, e.g. "San Francisco, CA" — reassurance it's local. */
  place: string;
  /** Sunrise / sunset as decimal hours, local time. */
  sunrise: number;
  sunset: number;
  /** One-line ambient footnote, e.g. "No rain expected · Wind 7 mph NW". */
  footnote: string;
  /** Current sky, for the ambient scene behind the card. */
  sky: Sky;
  /** Hourly temps across the day-arc window; drives the temperature curve. */
  hourly: HourlyTemp[];

  /* ---- for the simpler / briefing greeting cards (absent in older sample data) ---- */
  /** Today's high and low, °F. */
  high?: number;
  low?: number;
  /** "Feels like" right now, °F. */
  feelsLike?: number;
  /** Today's best chance of rain, %. */
  rainChance?: number;
  /** Rest of today: the next stretch with a real chance of rain (decimal hours), if any. */
  rainWindow?: { start: number; end: number; chance: number } | null;
  /** Rest of today: the strongest wind, mph, and when. */
  windPeak?: { mph: number; at: number };
  /** Rest of today: the peak UV index, when it's worth a mention (6+). */
  uvPeak?: { index: number; at: number } | null;
  /** Tomorrow at a glance. */
  tomorrow?: { high: number; low: number; condition: string; rainChance: number };
}

export interface Task {
  /** Stable id from the source system, when there is one. */
  id?: string;
  name: string;
  priority: Priority;
  /** Project or context label shown as a chip, e.g. "Kestrel". */
  meta: string;
  /** Display string for the due column: "11:00", "EOD", "Today", "—". */
  due: string;
  /** Decimal hour for the arc tick, or null when the task has no clock time. */
  dueHour: number | null;
  /** Whole days past its due date (1 = yesterday); absent when not overdue. */
  overdueDays?: number;

  /* ---- detail (shown in the click-to-expand editor; optional) ---- */
  /** Source project id, for the "move to project" control. */
  projectId?: string;
  /** Longer notes. */
  description?: string;
  /** Label names (without the leading @). */
  labels?: string[];
  /** True when the due date repeats. */
  isRecurring?: boolean;
  /** The repeat rule, e.g. "every saturday" — only when isRecurring. */
  recurrence?: string;
  /** Hard deadline (distinct from due), ISO date or null. */
  deadline?: string | null;
  /** Planned working time in minutes, or null. */
  durationMinutes?: number | null;

  /* ---- as Todoist shows it (the task row mirrors the Todoist app) ---- */
  /** Todoist's own P1–P4 (1 = red/urgent … 4 = none); `priority` collapses P2/P3. */
  todoistPriority?: 1 | 2 | 3 | 4;
  /** Section name within the project, shown as "Project / Section". */
  section?: string;
  /** The project's color as hex, for the "#" mark. */
  projectColor?: string;
  /** Section id, so "Move to…" can mark where the task is now. */
  sectionId?: string;
  /** The local day it's due, "YYYY-MM-DD" (absent with no due date). */
  dueDate?: string;
  /** How often the dashboard pushed it to a later day (`lib/deferrals.ts`); absent when never. */
  deferrals?: number;
}

/** A Todoist project, for the task editor's "move to" control. */
export interface Project {
  id: string;
  name: string;
  /** The project's color as hex, for the "#" mark. */
  color?: string;
  /** Todoist's Inbox: where unclarified tasks wait, so not a place to file one. */
  inbox?: boolean;
}

/** A Todoist section, for the task menu's "Move to…". */
export interface Section {
  id: string;
  name: string;
  projectId: string;
}

export interface AgendaEvent {
  /** Set only for events the dashboard can open and edit (its own Google connection). */
  id?: string;
  /** The invitation's iCalUID: the same on every calendar it's on, so copies can be dropped. */
  uid?: string;
  /** Finds copies of this occurrence even after it moves, and which is newest (`lib/event-copies.ts`). */
  copy?: { key: string; sequence: number };
  name: string;
  /** Location / video link / attendee summary, e.g. "Zoom · 6 people". */
  where: string;
  /** Start / end as decimal hours, local time. */
  start: number;
  end: number;
  kind: EventKind;
  /** The event's Google color family (its own, else its calendar's); absent for sample data. */
  color?: EventColor;
  /** An all-day event: a banner, not booked time. `start`/`end` are 0 and 24. */
  allDay?: boolean;
  /** Marked "free" in Google: drawn, but it can't conflict and doesn't take up time. */
  free?: boolean;
  /**
   * Your own answer when you're a guest. "needsAction" (not answered yet) is drawn hatched and,
   * like `free`, takes no time: out of conflicts, free gaps and booked hours (`lib/event-status.ts`).
   */
  response?: RsvpStatus;
  /** Google reminders in minutes before the start, nearest first (`eventReminders`); event alerts use the nearest. */
  reminders?: number[];

  /* ---- detail (shown in the click-to-expand card; optional) ---- */
  /** Physical location or room. */
  location?: string;
  /** Video-call URL (Meet / Zoom / Teams …). */
  meetingLink?: string;
  /** Plain-text description / agenda. */
  description?: string;
  /** Number of invitees. */
  attendeeCount?: number;
  /** Link to open the event in its source calendar. */
  htmlLink?: string;
}

export type RsvpStatus = "accepted" | "declined" | "tentative" | "needsAction";

export interface EventGuest {
  /** Their name when Google has one, else their email. */
  name: string;
  email?: string;
  status: RsvpStatus;
  organizer: boolean;
  self: boolean;
}

/** What the event card loads when it opens: too much to carry on every refresh. */
export interface EventDetails {
  /** "Weekly on Monday, 9 times"; absent for a one-off. */
  recurrence?: string;
  guests: EventGuest[];
  /** "10 minutes before". */
  reminders: string[];
  /** The calendar it's on. */
  calendar: string;
  /** You can answer it here (not a read-only shared calendar). */
  canWrite: boolean;
  /** You can also change its details: you organize it, it's the calendar's own, or guests may edit. */
  canEdit: boolean;
  /** Your own answer, when you're on the guest list. */
  rsvp: RsvpStatus | null;
  /** The whole description; `AgendaEvent.description` is cut short. */
  description?: string;
}

export interface Reply {
  id?: string;
  /** Gmail thread id: Archive clears the whole conversation. */
  threadId?: string;
  /** Display name of the sender. */
  from: string;
  subject: string;
  /** Relative age string, e.g. "18h", "1d", "3d". */
  age: string;
  /** Short reason chip, e.g. "Blocking her", "Answer yes/no". */
  note: string;
  /** Gmail's own preview of the message text, entities decoded. */
  snippet?: string;
  /** Still unread — shown with a small marker. */
  unread?: boolean;
  urgency: Urgency;
  /** When it arrived (epoch ms), for newest-first order. */
  at?: number;
  /** Newsletter, promotion, social or automated mail: still shown, but background AI triage skips it. */
  bulk?: boolean;
  /** From a person or from a list/service (`classifyMessage`): Messages groups by it, never hides. */
  group?: MessageClass;
}

/** An email I sent that nobody has answered yet ("Waiting on others"). */
export interface Waiting {
  /** Gmail thread id. */
  id: string;
  /** Who it went to: "Priya Raman", or "Sam Lee +1". */
  to: string;
  subject: string;
  /** Whole days since I sent it. */
  days: number;
  /** The thread in Gmail, in the connected account. */
  url: string;
  /** My last message in the thread: what a follow-up draft replies to. */
  lastId: string;
}

/** What AI triage would do with an email. Only ever a proposal; a click applies it. */
/** "archive" lets an email go: out of the inbox, never deleted. */
export type TriageAction = "archive" | "task" | "reply" | "file" | "leave";

export interface TriageSuggestion {
  /** Gmail message id. */
  id: string;
  action: TriageAction;
  /** "file": the Gmail label to move it to. "reply": where to file it once answered (optional). */
  label?: string;
  reason: string;
  /** What the message is about, in a line. */
  summary?: string;
  /** The model wrote a summary but it failed the screen (`summary-guard`): don't ask again. */
  summaryHeld?: boolean;
}

/** For a sent email nobody answered: follow up, or let it go. */
export interface Nudge {
  action: "nudge" | "let_go";
  reason: string;
  /** "nudge": a short follow-up, written ahead of time. Saved to Gmail only as a draft, on a click. */
  draft?: string;
}

/** The visible span of the day on the arc. */
export interface ArcWindow {
  from: number;
  to: number;
}

/**
 * Per-slice provenance:
 * - `live` — a configured source answered
 * - `mock` — a configured source failed, so this is sample data (worth flagging)
 * - `off`  — nothing configured for this slice; sample data is expected
 */
export type SliceSource = "live" | "mock" | "off";

export interface SourceStatus {
  weather: SliceSource;
  tasks: SliceSource;
  calendar: SliceSource;
  email: SliceSource;
  summary: SliceSource;
}

/** An event as the week's expanded view draws it. */
/** The full event (location, link, notes…), so a click in the week opens the same card as today's calendar. */
export type WeekEvent = AgendaEvent;

/** A task due on a day of the week, for the expanded view. */
export interface WeekTask {
  id?: string;
  name: string;
  priority: Priority;
  /** Decimal hour when the task has a clock time. */
  dueHour: number | null;
}

/** One day of the week strip: how much of it is spoken for. */
export interface WeekDay {
  iso: string;
  /** "Wed". */
  name: string;
  /** Day of month, "28". */
  date: string;
  isToday: boolean;
  /** Hours of timed events, or null when that day's calendar couldn't be read. */
  bookedHours: number | null;
  eventCount: number | null;
  /** Todoist tasks due that day, or null when tasks aren't connected. */
  tasksDue: number | null;
  /** Booked + estimated task time is past the "heavy" line. */
  heavy: boolean;
  /** The day's events, for the expanded view (null when the calendar couldn't be read). */
  events: WeekEvent[] | null;
  /** The day's tasks, for the expanded view (null when tasks aren't connected). */
  tasks: WeekTask[] | null;
}

/** Everything one render of the dashboard needs. */
export interface DashboardData {
  /** Nothing is set up: every card shows sample data. "hosted" on Vercel, "local" otherwise. */
  demo?: "local" | "hosted" | null;
  user: UserInfo;
  today: TodayInfo;
  weather: Weather;
  /** One-sentence "shape of the day" note (AI-generated when configured). */
  dayNote: string;
  tasks: Task[];
  /**
   * Open tasks with a Todoist deadline within a few days, for "at risk" (`deadline-risk.ts`);
   * null when tasks aren't live. Optional: the demo and older shapes leave it out.
   */
  deadlineTasks?: Task[] | null;
  agenda: AgendaEvent[];
  replies: Reply[];
  /** Sent emails still waiting on an answer; empty when Gmail isn't connected or can't be read. */
  waiting: Waiting[];
  /** Slack, work and school mail waiting on me (Composio); the personal inbox is `replies`. */
  messages: Message[];
  /** Composio is configured: Messages shows the real channels, not sample rows. */
  comms: boolean;
  /** The message channels read this render (configured and answered): the all-clear names only these. */
  channels: Channel[];
  /** Today's conflicts marked "It's fine" on any device (`okKey`s); empty without a store. */
  okConflicts: string[];
  /** Cross-device state (`lib/shared-state.ts`): ids and times only; absent or empty without a store. */
  shared?: SharedSnapshot;
  /** The one thing picked for today and for tomorrow (any device); absent or null when none. */
  highlights?: Highlights;
  arc: ArcWindow;
  /** The weather card's own window — same end as `arc`, an independently
   *  configurable start (see `DashboardSettings.weatherStart`). */
  weatherArc: ArcWindow;
  sources: SourceStatus;
  /** A failed slice showing its last good read instead (`lib/last-good.ts`): when that read was
   *  (epoch ms). Only set on a `mock` slice; never in the demo. */
  asOf?: { tasks?: number; calendar?: number };
  /** Every read that failed this render: what's missing, why, and the fix. Empty in demo mode. */
  issues: SourceIssue[];
  /** Google is configured but its stored connection is dead (revoked or
   *  expired refresh token) — the cards offer a "Reconnect" link. */
  googleReconnect: boolean;
  /** Events can be dropped, edited and planned here: Google's calendar is live. False with only a
   *  read-only calendar link (`ICAL_URLS`); left out in the demo. */
  calendarWritable?: boolean;
  /** Google Calendar is one of the calendar's sources on this load (its logo shows); false when the
   *  calendar is only calendar links. Left out in the demo. */
  googleCalendar?: boolean;
  /** "Google sign-in ends tomorrow at 9:05am" while a Testing-mode sign-in has under a day left; else null. */
  googleEnding?: string | null;
  /** Today + the next six days; null when neither calendar nor tasks are connected. */
  week: WeekDay[] | null;
  /** AI features are available (model + Google both configured). */
  ai: boolean;
  /** Todoist is connected, so "Make task" on an email can write to it. */
  canAddTasks: boolean;
  /** How much is waiting in Clarify; null when neither source answered. */
  clarifyCount: number | null;
  /** Tasks finished today (Todoist's completed list), newest first; null when it wasn't read. */
  doneToday?: DoneTask[] | null;
  /** Every connection's state on this load, the MCP server and the running version (Connections window). */
  connections: ConnectionsView;
  /** Today's all-day events (deadlines, holidays, terms), shown as banners. Kept out of `agenda`. */
  allDay: AgendaEvent[];
  /**
   * AI triage already done in the background, by message id (null: looked at, nothing to suggest).
   * An email missing here hasn't been looked at yet.
   */
  triage: Record<string, TriageSuggestion | null>;
  /** Background suggestions for `waiting`, by thread id. */
  nudges: Record<string, Nudge>;
}

/** One rough item in Clarify mode: an Inbox task or a thread under the to-do label. */
export interface ClarifyItem {
  kind: "task" | "email" | "note";
  /** Todoist task id, Gmail thread id, or Notion page id. */
  id: string;
  title: string;
  /** Task notes, or the email's preview. */
  detail?: string;
  /** Email: who it's from. */
  from?: string;
  /** Email: the newest labeled message, which the body and reply draft read from. */
  messageId?: string;
  /** Epoch ms, for "how long has this been sitting". */
  addedAt: number;
  /** Task: the date already on it, "YYYY-MM-DD". */
  dueDate?: string;
  /** Task: Todoist's P1–P4 (1 = urgent). */
  priority?: 1 | 2 | 3 | 4;
  /** Email in a Composio inbox (work or school) instead of the personal one. */
  account?: "work" | "school";
  /** Email: where it opens in Gmail, in the right account. Note: the Notion page. */
  url?: string;
  /** Note: the type and projects it already has in Notion, so undo can put them back. */
  noteType?: string;
  noteProjects?: string[];
  /** Task: labels, duration and deadline already on it. */
  labels?: string[];
  durationMinutes?: number;
  deadline?: string;
}
