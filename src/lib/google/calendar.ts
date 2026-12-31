/**
 * Phase 4 — Agenda via Google Calendar API v3 (read/write on events).
 */

import "server-only";
import { config } from "@/lib/config";
import { dayBoundsUtc, decimalHourForTimestamp, isoDateInZone } from "@/lib/time";
import { describeRecurrence, reminderLabel } from "@/lib/recurrence";
import type { AgendaEvent, EventDetails, EventGuest, EventKind, RsvpStatus } from "@/lib/types";
import { googleFetch } from "./tokens";
import { meetingLinkOf } from "@/lib/meeting-link";
import { selfResponse } from "@/lib/event-status";
import { eventReminders } from "@/lib/event-alerts";
import { copyKey, dropStaleCopies } from "@/lib/event-copies";
import { colorFromHex, colorFromId, isEventColor, type EventColor } from "@/lib/event-colors";

const CAL_BASE = "https://www.googleapis.com/calendar/v3";

/** Cache tag on agenda reads — mutations call `revalidateTag(CALENDAR_TAG)`. */
export const CALENDAR_TAG = "calendar";

interface GCalDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface GCalEvent {
  id: string;
  /** Shared by every copy of the same invitation across calendars. */
  iCalUID?: string;
  summary?: string;
  location?: string;
  description?: string;
  hangoutLink?: string;
  htmlLink?: string;
  status?: string;
  start: GCalDateTime;
  end: GCalDateTime;
  attendees?: { email?: string; displayName?: string; responseStatus?: string; self?: boolean; organizer?: boolean }[];
  organizer?: { email?: string; displayName?: string; self?: boolean };
  /** On a single occurrence: the series it belongs to, which holds the repeat rule. */
  recurringEventId?: string;
  /** On a single occurrence: when it was first due, which stays put when it's moved. */
  originalStartTime?: GCalDateTime;
  /** The invitation's revision; goes up when it's rescheduled. */
  sequence?: number;
  /** On the series: "RRULE:FREQ=WEEKLY;BYDAY=MO", among others. */
  recurrence?: string[];
  guestsCanModify?: boolean;
  reminders?: { useDefault?: boolean; overrides?: { minutes?: number }[] };
  eventType?: string;
  /** "transparent": shown as free in Google Calendar. */
  transparency?: string;
  /** Set only when the event has its own color ("1"–"11"); otherwise it shows its calendar's. */
  colorId?: string;
  conferenceData?: {
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

interface GCalListResponse {
  items: GCalEvent[];
}

interface GCalListEntry {
  id: string;
  deleted?: boolean;
  accessRole?: string;
  /** The calendar's color as the viewer set it, e.g. "#16a765". */
  backgroundColor?: string;
  summary?: string;
  /** The viewer's own rename of a calendar, when they've set one. */
  summaryOverride?: string;
  primary?: boolean;
  defaultReminders?: { minutes?: number }[];
}

interface GCalCalendarListResponse {
  items?: GCalListEntry[];
}

/**
 * Every calendar this account can see — including one shared from a
 * different Google account — minus `GOOGLE_CALENDAR_EXCLUDE_IDS`.
 * `freeBusyReader` is the lowest access role, so a "see only free/busy"
 * share is still included (its events just come back opaque; `classify()`
 * and the "(busy)" fallback already handle that).
 */
async function discoverCalendars(): Promise<
  { id: string; color?: EventColor; label: string; role?: string; defaultReminders: number[] }[]
> {
  // Writable calendars first: when the same event shows up on two calendars,
  // `dedupeEvents` keeps the first copy, and that should be one you can edit.
  const ROLE_RANK: Record<string, number> = { owner: 0, writer: 1, reader: 2, freeBusyReader: 3 };
  const url = new URL(`${CAL_BASE}/users/me/calendarList`);
  url.searchParams.set("minAccessRole", "freeBusyReader");

  const res = await googleFetch(url, {
    next: { revalidate: 300, tags: [CALENDAR_TAG] },
  });
  if (!res.ok) throw new Error(`Google CalendarList responded ${res.status}`);
  const data = (await res.json()) as GCalCalendarListResponse;

  const excluded = new Set(config.google.calendarExcludeIds.map((id) => id.toLowerCase()));
  return (data.items ?? [])
    .filter((c) => !c.deleted && !excluded.has(c.id.toLowerCase()))
    .sort((a, b) => (ROLE_RANK[a.accessRole ?? ""] ?? 4) - (ROLE_RANK[b.accessRole ?? ""] ?? 4))
    .map((c) => {
      const label = calendarLabel(c);
      // A dashboard-only override (GOOGLE_CALENDAR_COLORS), by id or legend name, beats Google's color.
      const override = config.google.calendarColors[c.id.toLowerCase()] ?? config.google.calendarColors[label.toLowerCase()];
      return {
        id: c.id,
        label,
        color: isEventColor(override) ? override : colorFromHex(c.backgroundColor),
        role: c.accessRole,
        defaultReminders: (c.defaultReminders ?? []).flatMap((r) => (r.minutes == null ? [] : [r.minutes])),
      };
    });
}

/**
 * A short name for the legend: the viewer's own rename if any; the primary
 * calendar is "Personal"; another account's calendar is named by its domain
 * ("example.edu" → "Example", "lab.example.edu" → "Lab"); a shared
 * calendar by its title without "[TEAM]"-style tags.
 */
function calendarLabel(c: GCalListEntry): string {
  if (c.summaryOverride?.trim()) return c.summaryOverride.trim();
  if (c.primary) return "Personal";
  const at = c.id.indexOf("@");
  if (at > 0 && !/calendar\.google\.com$/.test(c.id)) {
    const domain = c.id.slice(at + 1).toLowerCase();
    if (domain === "gmail.com" || domain === "googlemail.com") return c.id.slice(0, at);
    const word = domain.split(".")[0];
    return word.length <= 4 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1);
  }
  return (c.summary ?? "Calendar").replace(/\[[^\]]*\]/g, "").trim() || "Calendar";
}

/** An event's color family: its own color if set, else its calendar's. */
function eventColor(e: GCalEvent, calendarColor: EventColor | undefined): EventColor | undefined {
  return colorFromId(e.colorId) ?? calendarColor;
}

/**
 * The same invitation on two connected calendars (yours + one shared with
 * you) comes back once per calendar, with the same `iCalUID`. Keep the first
 * copy of each (uid, start) — start is part of the key because a recurring
 * series shares one uid across its instances. Events without a uid are kept.
 */
function dedupeEvents<T extends { event: GCalEvent }>(events: T[]): T[] {
  const seen = new Set<string>();
  return events.filter(({ event: e }) => {
    if (!e.iCalUID) return true;
    const key = `${e.iCalUID}|${e.start?.dateTime ?? e.start?.date}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The key shared by every copy of this occurrence, and its revision. */
function copyOf(e: GCalEvent, timezone: string): AgendaEvent["copy"] {
  const first = e.originalStartTime;
  const day = first?.date ?? (first?.dateTime ? isoDateInZone(new Date(first.dateTime), timezone) : undefined);
  const key = copyKey(e.iCalUID, day);
  return key ? { key, sequence: e.sequence ?? 0 } : undefined;
}

/** Copies left at an event's old time by a calendar that hasn't caught up with a move. */
function currentCopies<T extends { calendarId?: string; event: GCalEvent }>(events: T[], timezone: string): T[] {
  return dropStaleCopies(events, ({ calendarId, event: e }) => ({
    source: calendarId ?? "",
    // A declined or cancelled copy says nothing about where the meeting is now.
    ...(e.status === "cancelled" || isSkipped(e) ? {} : copyOf(e, timezone)),
    at: e.start?.dateTime ? Date.parse(e.start.dateTime) : (e.start?.date ?? ""),
  }));
}

const FOCUS_RE = /\b(focus|deep work|deep-work|heads?[- ]down|no meeting|writing|block)\b/i;

/** Declined meetings and timed working-location markers aren't part of the day. */
const isSkipped = (e: GCalEvent) =>
  e.eventType === "workingLocation" || Boolean(e.attendees?.some((a) => a.self && a.responseStatus === "declined"));

function classify(event: GCalEvent): EventKind {
  const summary = event.summary ?? "";
  if (event.eventType === "focusTime" || FOCUS_RE.test(summary)) return "focus";
  const others = (event.attendees ?? []).filter((a) => !a.self).length;
  if (others > 0 || event.hangoutLink || /zoom|meet|teams/i.test(event.location ?? "")) {
    return "meeting";
  }
  return "personal";
}

function whereText(event: GCalEvent, kind: EventKind): string {
  const others = (event.attendees ?? []).filter((a) => !a.self).length;
  if (event.hangoutLink) {
    return others > 0 ? `Google Meet · ${others + 1} people` : "Google Meet";
  }
  if (event.location) {
    return others > 0 ? `${event.location} · ${others + 1} people` : event.location;
  }
  if (kind === "meeting" && others > 0) return `${others + 1} people`;
  return kind === "focus" ? "Blocked" : "Personal";
}

/** Google returns description as HTML — flatten it to plain text. */
function toPlainText(html: string | undefined, max = 800): string | undefined {
  if (!html) return undefined;
  const text = html
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|li)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text ? text.slice(0, max) : undefined;
}

/** The fields an event's card needs, shared by today's agenda and the week. */
function cardFields(e: GCalEvent, kind: EventKind) {
  const others = (e.attendees ?? []).filter((a) => !a.self).length;
  return {
    where: whereText(e, kind),
    location: e.location?.trim() || undefined,
    meetingLink: meetingLinkOf(e),
    description: toPlainText(e.description),
    attendeeCount: others > 0 ? others + 1 : undefined,
    htmlLink: e.htmlLink,
    free: e.transparency === "transparent" ? true : undefined,
    response: selfResponse(e.attendees),
  };
}

/** One calendar's events for a time range. Thrown errors are the caller's problem. */
async function fetchCalendarEvents(
  calendarId: string,
  timeMin: string,
  timeMax: string,
  { maxResults = 25, revalidate = 60 }: { maxResults?: number; revalidate?: number } = {},
): Promise<GCalEvent[]> {
  const url = new URL(`${CAL_BASE}/calendars/${encodeURIComponent(calendarId)}/events`);
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("timeMax", timeMax);
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", String(maxResults));

  const res = await googleFetch(url, {
    next: { revalidate, tags: [CALENDAR_TAG] },
  });
  if (!res.ok) {
    throw new Error(`Google Calendar (${calendarId}) responded ${res.status}`);
  }
  const data = (await res.json()) as GCalListResponse;
  return data.items ?? [];
}

export async function getAgenda(
  todayIso: string,
  timezone: string,
): Promise<AgendaEvent[]> {
  const { timeMin, timeMax } = dayBoundsUtc(todayIso, timezone);
  const calendars = await discoverCalendars();
  const calendarIds = calendars.map((c) => c.id);

  // One failed/inaccessible shared calendar (revoked access, a typo'd id)
  // shouldn't blank out the whole agenda — merge whatever succeeded and log
  // the rest, the same way `dashboard-data.ts` degrades other sources.
  const results = await Promise.allSettled(
    calendarIds.map((id) => fetchCalendarEvents(id, timeMin, timeMax)),
  );

  const events: SourcedEvent[] = [];
  results.forEach((result, i) => {
    if (result.status === "fulfilled") {
      for (const event of result.value) events.push({ calendarId: calendarIds[i], calendarColor: calendars[i].color, defaultReminders: calendars[i].defaultReminders, event });
    } else if (process.env.NODE_ENV !== "production") {
      console.warn(`[calendar] ${calendarIds[i]} → skipped:`, (result.reason as Error).message);
    }
  });
  if (results.length > 0 && results.every((r) => r.status === "rejected")) {
    throw new Error("Every discovered calendar failed");
  }

  return timedEvents(events, todayIso, timezone);
}

/**
 * One calendar event and where it came from. `calendarId` is set for the dashboard's own Google
 * connection (the event can be opened, moved and edited here); it's absent for calendars read
 * through Composio, which are shown read-only and open in Google Calendar.
 */
export interface SourcedEvent {
  calendarId?: string;
  calendarColor?: EventColor;
  /** The calendar's default reminders, for events that use them (own Google connection only). */
  defaultReminders?: number[];
  event: GCalEvent;
}

const idFor = (calendarId: string | undefined, e: GCalEvent) => (calendarId ? compositeId(calendarId, e.id) : undefined);

/** Today's timed events from any calendars, de-duplicated by invitation, earliest first. */
export function timedEvents(events: SourcedEvent[], todayIso: string, timezone: string): AgendaEvent[] {
  return dedupeEvents(
    currentCopies(
      events.filter(({ event: e }) => e.status !== "cancelled" && e.start?.dateTime && e.end?.dateTime && !isSkipped(e)),
      timezone,
    ),
  )
    .map<AgendaEvent>(({ calendarId, calendarColor, defaultReminders, event: e }) => {
      const kind = classify(e);
      const reminders = eventReminders(e.reminders, defaultReminders);
      return {
        // Event ids are only unique within their own calendar — the real
        // calendar id (not a positional index, which shifts if discovery
        // ever returns a different order) makes each id independently
        // resolvable for a later edit/delete. See `parseCompositeId`.
        id: idFor(calendarId, e),
        uid: e.iCalUID,
        copy: copyOf(e, timezone),
        name: e.summary?.trim() || "(busy)",
        start: decimalHourForTimestamp(e.start.dateTime as string, todayIso, timezone),
        end: decimalHourForTimestamp(e.end.dateTime as string, todayIso, timezone),
        kind,
        color: eventColor(e, calendarColor),
        ...cardFields(e, kind),
        ...(reminders.length ? { reminders } : {}),
      };
    })
    .filter((e) => e.end > e.start)
    .sort((a, b) => a.start - b.start);
}

/** Today's all-day events from any calendars, as banners. */
export function allDayEvents(events: SourcedEvent[], todayIso: string, timezone: string): AgendaEvent[] {
  return dedupeEvents(currentCopies(events, timezone).filter(({ event: e }) => isBanner(e) && coversDay(e, todayIso))).map(({ calendarId, calendarColor, event }) =>
    allDayEvent(calendarId, calendarColor, event, timezone),
  );
}

/**
 * Several days at once from each calendar's events for the whole range: one list per day, in
 * order. An event that spans days appears in each, clipped to that day; all-day events appear as
 * banners on every day they cover.
 */
export function weekFromEvents(lists: { calendarId?: string; calendarColor?: EventColor; events: GCalEvent[] }[], dayIsos: string[], timezone: string): AgendaEvent[][] {
  const byDay: AgendaEvent[][] = dayIsos.map(() => []);
  const seen = dayIsos.map(() => new Set<string>());
  const all = lists.flatMap(({ calendarId, calendarColor, events }) => events.map((event) => ({ calendarId, calendarColor, event })));
  for (const { calendarId, calendarColor, event: e } of currentCopies(all, timezone)) {
    if (e.start?.date && isBanner(e)) {
      dayIsos.forEach((day, d) => {
        if (coversDay(e, day)) byDay[d].push(allDayEvent(calendarId, calendarColor, e, timezone));
      });
    }
    if (e.status === "cancelled" || !e.start?.dateTime || !e.end?.dateTime || isSkipped(e)) continue;
    const startTs = e.start.dateTime;
    const endTs = e.end.dateTime;
    dayIsos.forEach((day, d) => {
      const start = decimalHourForTimestamp(startTs, day, timezone);
      const end = decimalHourForTimestamp(endTs, day, timezone);
      if (end <= start) return; // not on this day (both clamp to the same edge)
      // One invitation on two calendars: same rule as `dedupeEvents`.
      if (e.iCalUID) {
        const key = `${e.iCalUID}|${startTs}`;
        if (seen[d].has(key)) return;
        seen[d].add(key);
      }
      const kind = classify(e);
      byDay[d].push({
        id: idFor(calendarId, e),
        uid: e.iCalUID,
        copy: copyOf(e, timezone),
        name: e.summary?.trim() || "(busy)",
        start,
        end,
        kind,
        color: eventColor(e, calendarColor),
        ...cardFields(e, kind),
      });
    });
  }
  return byDay.map((list) => list.sort((a, b) => a.start - b.start));
}

/**
 * The week strip's data: several later days from ONE request per calendar (the
 * whole range at once), instead of a full `getAgenda` per day. That is roughly
 * (calendars) requests instead of (days x (1 + calendars)), which matters
 * because Google was cutting off the burst of parallel connections the
 * per-day version opened on every refresh.
 *
 * `dayIsos` are consecutive local dates. Returns one list per day, in order;
 * an event that spans days appears in each, clipped to that day (same clamping
 * as `getAgenda`).
 * Week-ahead data changes slowly, so it is cached longer than today's agenda.
 */
export async function getWeekAgendas(
  dayIsos: string[],
  timezone: string,
): Promise<AgendaEvent[][]> {
  if (dayIsos.length === 0) return [];

  const { timeMin } = dayBoundsUtc(dayIsos[0], timezone);
  const { timeMax } = dayBoundsUtc(dayIsos[dayIsos.length - 1], timezone);
  const calendars = await discoverCalendars();
  const calendarIds = calendars.map((c) => c.id);

  const results = await Promise.allSettled(
    calendarIds.map((id) =>
      fetchCalendarEvents(id, timeMin, timeMax, { maxResults: 250, revalidate: 300 }),
    ),
  );
  if (results.length > 0 && results.every((r) => r.status === "rejected")) {
    throw new Error("Every discovered calendar failed");
  }

  return weekFromEvents(
    results.flatMap((r, i) => (r.status === "fulfilled" ? [{ calendarId: calendarIds[i], calendarColor: calendars[i].color, events: r.value }] : [])),
    dayIsos,
    timezone,
  );
}

/** Does this all-day event cover `day`? Google's end date is the day after it finishes. */
function coversDay(e: GCalEvent, day: string): boolean {
  const start = e.start?.date;
  const end = e.end?.date ?? start;
  return Boolean(start && end && start <= day && day < end);
}

function allDayEvent(calendarId: string | undefined, color: EventColor | undefined, e: GCalEvent, timezone: string): AgendaEvent {
  const kind = classify(e);
  return {
    id: idFor(calendarId, e),
    uid: e.iCalUID,
    copy: copyOf(e, timezone),
    name: e.summary?.trim() || "(busy)",
    start: 0,
    end: 24,
    kind,
    allDay: true,
    color: eventColor(e, color),
    ...cardFields(e, kind),
  };
}

/** "Working from home"-style all-day markers aren't events you'd want a banner for. */
const isBanner = (e: GCalEvent) => e.status !== "cancelled" && e.eventType !== "workingLocation";

/**
 * Today's all-day events. Same request as `getAgenda`, so it comes from the same cached fetch.
 * Separate because the agenda is timed events only: everything that reads it (conflicts, the
 * next-up line, free gaps) would otherwise treat a deadline as a 24-hour meeting.
 */
export async function getAllDayEvents(todayIso: string, timezone: string): Promise<AgendaEvent[]> {
  const { timeMin, timeMax } = dayBoundsUtc(todayIso, timezone);
  const calendars = await discoverCalendars();
  const results = await Promise.allSettled(calendars.map((c) => fetchCalendarEvents(c.id, timeMin, timeMax)));
  return allDayEvents(
    results.flatMap((r, i) => (r.status === "fulfilled" ? r.value.map((event) => ({ calendarId: calendars[i].id, calendarColor: calendars[i].color, event })) : [])),
    todayIso,
    timezone,
  );
}

/* ---------- editing an event ---------- */

/** `AgendaEvent.id` is `<encoded calendar id>:<event id>` — see `getAgenda`. */
function compositeId(calendarId: string, eventId: string): string {
  return `${encodeURIComponent(calendarId)}:${eventId}`;
}

function parseCompositeId(id: string): { calendarId: string; eventId: string } {
  const sep = id.indexOf(":");
  // encodeURIComponent always escapes ":", so the first one found is
  // necessarily the separator, not part of the encoded calendar id.
  if (sep <= 0 || sep === id.length - 1) throw new Error("Malformed event id");
  return { calendarId: decodeURIComponent(id.slice(0, sep)), eventId: id.slice(sep + 1) };
}

function eventUrl(calendarId: string, eventId: string): string {
  // The id comes back from the browser, so it's encoded: a "/" or "?" in it
  // must not be able to point the request at a different Google resource.
  return `${CAL_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
}

async function getEvent(calendarId: string, eventId: string): Promise<GCalEvent> {
  const res = await googleFetch(eventUrl(calendarId, eventId), { cache: "no-store" });
  if (!res.ok) throw new Error(`Google Calendar responded ${res.status}`);
  return (await res.json()) as GCalEvent;
}

const RSVP: readonly RsvpStatus[] = ["accepted", "declined", "tentative", "needsAction"];
const rsvpOf = (s: string | undefined): RsvpStatus => (RSVP.includes(s as RsvpStatus) ? (s as RsvpStatus) : "needsAction");

/** Everything the event card shows beyond the agenda: repeat rule, guests, reminders, calendar. */
export async function getEventDetails(id: string): Promise<EventDetails> {
  const { calendarId, eventId } = parseCompositeId(id);
  const [e, calendars] = await Promise.all([getEvent(calendarId, eventId), discoverCalendars().catch(() => [])]);
  // A single occurrence doesn't carry the rule; its series does.
  const series = e.recurringEventId ? await getEvent(calendarId, e.recurringEventId).catch(() => null) : e;
  const rule = series?.recurrence?.find((r) => r.startsWith("RRULE:"));
  const cal = calendars.find((c) => c.id === calendarId);
  const canWrite = cal ? cal.role === "owner" || cal.role === "writer" : true;

  const guests: EventGuest[] = (e.attendees ?? [])
    .map((a) => ({
      name: a.displayName?.trim() || a.email || "Guest",
      email: a.email,
      status: rsvpOf(a.responseStatus),
      organizer: Boolean(a.organizer),
      self: Boolean(a.self),
    }))
    .sort((a, b) => Number(b.organizer) - Number(a.organizer));


  return {
    recurrence: describeRecurrence(rule) ?? undefined,
    guests,
    reminders: eventReminders(e.reminders, cal?.defaultReminders).map(reminderLabel),
    calendar: cal?.label ?? "Calendar",
    canWrite,
    // Write access isn't enough: Google keeps the details to the organizer unless guests may edit.
    canEdit:
      canWrite &&
      (Boolean(e.organizer?.self) || Boolean(e.guestsCanModify) || e.organizer?.email?.toLowerCase() === calendarId.toLowerCase()),
    rsvp: guests.find((g) => g.self)?.status ?? null,
    description: toPlainText(e.description, 6000),
  };
}

/**
 * Answer an invitation, for this occurrence. Google stores the answer on the guest list, so the
 * whole list goes back with one entry changed. `sendUpdates=none`: no email goes out from this.
 */
export async function setRsvp(id: string, status: RsvpStatus): Promise<void> {
  const { calendarId, eventId } = parseCompositeId(id);
  const e = await getEvent(calendarId, eventId);
  const attendees = e.attendees ?? [];
  if (!attendees.some((a) => a.self)) throw new Error("You aren't on this event's guest list.");
  const url = new URL(eventUrl(calendarId, eventId));
  url.searchParams.set("sendUpdates", "none");
  const res = await googleFetch(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ attendees: attendees.map((a) => (a.self ? { ...a, responseStatus: status } : a)) }),
  });
  if (!res.ok) throw new Error(writeErrorMessage("update", res.status));
}

/**
 * A 403 here has consistently meant "correctly-scoped token, self-organized
 * event, still rejected" in testing against a Google Workspace (school)
 * account — almost certainly a domain admin's API access-control policy
 * restricting Calendar writes for unverified apps, not anything this app's
 * OAuth flow or request shape can fix. Surfacing that distinction beats a
 * bare status code.
 */
function writeErrorMessage(action: string, status: number): string {
  if (status === 403) {
    return (
      `Google Calendar ${action} responded 403 (Forbidden). If your Google ` +
      `account is managed by a school or employer, this is usually their ` +
      `Workspace admin restricting third-party apps from editing Calendar — ` +
      `not something this app can work around.`
    );
  }
  return `Google Calendar ${action} responded ${status}`;
}

/**
 * Delete a single occurrence. `getAgenda` lists with `singleEvents=true`, so
 * `eventId` here already names one instance, not the recurring series — a
 * recurring event's other occurrences are untouched, matching Google
 * Calendar's own default "This event" behavior.
 */
export async function deleteEvent(id: string): Promise<void> {
  const { calendarId, eventId } = parseCompositeId(id);
  const res = await googleFetch(eventUrl(calendarId, eventId), {
    method: "DELETE",
  });
  // 410 means it's already gone (e.g. deleted elsewhere) — treat as success.
  if (!res.ok && res.status !== 410) {
    throw new Error(writeErrorMessage("delete", res.status));
  }
}

export interface EventTimePatch {
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:MM", 24-hour */
  time: string;
  timeZone: string;
}

export interface EventPatch {
  summary?: string;
  location?: string;
  description?: string;
  /** Rescheduling: both are required together (Google needs a valid pair). */
  start?: EventTimePatch;
  end?: EventTimePatch;
}

/** Undo of `deleteEvent`: Google keeps a deleted event as "cancelled", so this brings it back. */
export async function restoreEvent(id: string): Promise<void> {
  const { calendarId, eventId } = parseCompositeId(id);
  const res = await googleFetch(eventUrl(calendarId, eventId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "confirmed" }),
  });
  if (!res.ok) throw new Error(writeErrorMessage("update", res.status));
}

/** Same single-occurrence semantics as `deleteEvent`. */
export async function updateEvent(id: string, patch: EventPatch): Promise<void> {
  const { calendarId, eventId } = parseCompositeId(id);

  const body: Record<string, unknown> = {};
  if (patch.summary !== undefined) body.summary = patch.summary;
  if (patch.location !== undefined) body.location = patch.location;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.start) {
    body.start = { dateTime: `${patch.start.date}T${patch.start.time}:00`, timeZone: patch.start.timeZone };
  }
  if (patch.end) {
    body.end = { dateTime: `${patch.end.date}T${patch.end.time}:00`, timeZone: patch.end.timeZone };
  }

  const res = await googleFetch(eventUrl(calendarId, eventId), {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(writeErrorMessage("update", res.status));
}

export interface NewEvent {
  summary: string;
  description?: string;
  /** A calendar from `listWritableCalendars`; the main one when absent. */
  calendarId?: string;
  start: EventTimePatch;
  end: EventTimePatch;
}

/**
 * The calendars an event can be created on: ones this account owns or can write to, main one
 * first, by the same short name the dashboard uses elsewhere.
 */
export async function listWritableCalendars(): Promise<{ id: string; label: string }[]> {
  const all = await discoverCalendars();
  return all.filter((c) => c.role === "owner" || c.role === "writer").map((c) => ({ id: c.id, label: c.label }));
}

/**
 * Create an event on the user's primary calendar (or a writable one they picked) — used by the Plan card's
 * "Block it" to put a task into an open gap. Returns the new event's
 * composite id (same shape `getAgenda` produces).
 */
export async function createEvent(input: NewEvent): Promise<string> {
  const calendarId = input.calendarId ?? "primary";
  const res = await googleFetch(`${CAL_BASE}/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      summary: input.summary,
      description: input.description,
      start: { dateTime: `${input.start.date}T${input.start.time}:00`, timeZone: input.start.timeZone },
      end: { dateTime: `${input.end.date}T${input.end.time}:00`, timeZone: input.end.timeZone },
    }),
  });
  if (!res.ok) throw new Error(writeErrorMessage("create", res.status));
  const created = (await res.json()) as { id: string };
  return compositeId(calendarId, created.id);
}
