/**
 * A small iCalendar (RFC 5545) reader for the read-only calendar link (`ICAL_URLS`). It turns the
 * VEVENTs of a feed into the same shape Google's API returns (`GCalEvent`), so the page's own
 * functions (`timedEvents`, `allDayEvents`, `weekFromEvents`) place them, and `mergeAgendas`
 * joins them with any other calendar. Pure, tested directly.
 *
 * What it understands, which covers the feeds Google, Apple (iCloud) and Outlook publish:
 * - DTSTART / DTEND / DURATION, as UTC ("…Z"), with a TZID (IANA, Outlook's Windows names, or a
 *   path ending in an IANA name), floating (read in the viewer's zone) or all-day (VALUE=DATE);
 * - RRULE with FREQ DAILY / WEEKLY / MONTHLY / YEARLY, INTERVAL, COUNT, UNTIL, BYDAY (with ordinals
 *   such as 2TU or -1FR), BYMONTHDAY, BYMONTH, BYSETPOS and WKST, expanded only over the window asked for;
 * - EXDATE, and RECURRENCE-ID overrides (a moved or cancelled single occurrence);
 * - STATUS:CANCELLED (left out) and TRANSP:TRANSPARENT (shown as free).
 * Anything it doesn't understand (HOURLY rules, RDATE) falls back to the first occurrence alone.
 */

import type { GCalEvent } from "@/lib/google/calendar";
import { instantForWallClock } from "@/lib/time";

const DAY_MS = 86_400_000;
/** A feed this big is almost certainly not a personal calendar; stop rather than stall the page. */
export const MAX_VEVENTS = 20_000;
/** Recurrence steps per series: a daily event since 1990 is about 13,000. */
const MAX_STEPS = 50_000;

// ---- Lines and properties --------------------------------------------------------------------

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Folded lines (a CRLF followed by a space or tab) joined back. */
export function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

/** `NAME;PARAM=a;PARAM2="b:c":value` → its parts. The first colon outside quotes ends the params. */
export function parseLine(line: string): Prop | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 1) return null;
  const head = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1) };
}

/** TEXT values: `\n`, `\,`, `\;` and `\\` back to what they stand for. */
export function unescapeText(v: string): string {
  return v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

// ---- Time zones --------------------------------------------------------------------------------

/** Outlook writes Windows zone names; the common ones, to IANA. */
const WINDOWS_ZONES: Record<string, string> = {
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "US Mountain Standard Time": "America/Phoenix",
  "Pacific Standard Time": "America/Los_Angeles",
  "Alaskan Standard Time": "America/Anchorage",
  "Hawaiian Standard Time": "Pacific/Honolulu",
  "Atlantic Standard Time": "America/Halifax",
  "Canada Central Standard Time": "America/Regina",
  "Mexico Standard Time": "America/Mexico_City",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "SA Pacific Standard Time": "America/Bogota",
  "E. South America Standard Time": "America/Sao_Paulo",
  "Argentina Standard Time": "America/Argentina/Buenos_Aires",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "W. Europe Standard Time": "Europe/Berlin",
  "Romance Standard Time": "Europe/Paris",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "E. Europe Standard Time": "Europe/Chisinau",
  "FLE Standard Time": "Europe/Kiev",
  "GTB Standard Time": "Europe/Bucharest",
  "Russian Standard Time": "Europe/Moscow",
  "Israel Standard Time": "Asia/Jerusalem",
  "South Africa Standard Time": "Africa/Johannesburg",
  "Arabian Standard Time": "Asia/Dubai",
  "India Standard Time": "Asia/Kolkata",
  "SE Asia Standard Time": "Asia/Bangkok",
  "China Standard Time": "Asia/Shanghai",
  "Singapore Standard Time": "Asia/Singapore",
  "Tokyo Standard Time": "Asia/Tokyo",
  "Korea Standard Time": "Asia/Seoul",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "E. Australia Standard Time": "Australia/Brisbane",
  "W. Australia Standard Time": "Australia/Perth",
  "New Zealand Standard Time": "Pacific/Auckland",
  UTC: "UTC",
  "Coordinated Universal Time": "UTC",
};

const zoneOk = new Map<string, boolean>();
function validZone(z: string): boolean {
  let ok = zoneOk.get(z);
  if (ok === undefined) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: z });
      ok = true;
    } catch {
      ok = false;
    }
    zoneOk.set(z, ok);
  }
  return ok;
}

/** A TZID as an IANA zone, or `fallback` (the viewer's) when it can't be read. */
export function resolveZone(tzid: string | undefined, fallback: string): string {
  if (!tzid) return fallback;
  const z = tzid.trim();
  if (WINDOWS_ZONES[z]) return WINDOWS_ZONES[z];
  if (/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(z) && validZone(z)) return z;
  if (z.toUpperCase() === "UTC" || z.toUpperCase() === "GMT") return "UTC";
  // "/mozilla.org/20070129_1/America/New_York", "/citadel.org/…/Europe/Paris": the IANA name at the end.
  const parts = z.split("/").filter(Boolean);
  for (let n = Math.min(3, parts.length); n >= 2; n--) {
    const tail = parts.slice(-n).join("/");
    if (validZone(tail)) return tail;
  }
  return fallback;
}

// ---- Dates as day numbers ------------------------------------------------------------------------

const dayOf = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY_MS;
export const isoOfDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const dayOfIso = (iso: string) => dayOf(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10)));
const weekday = (n: number) => new Date(n * DAY_MS).getUTCDay();
const ymd = (n: number) => {
  const d = new Date(n * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const monthLength = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** A start or end as written: an all-day date, or a wall-clock time in a zone ("UTC" for …Z). */
type When = { allDay: true; day: number } | { allDay: false; day: number; secs: number; zone: string };

export function parseWhen(p: Prop, fallbackZone: string): When | null {
  const v = p.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (date || p.params.VALUE === "DATE") {
    const m = date ?? /^(\d{4})(\d{2})(\d{2})/.exec(v);
    return m ? { allDay: true, day: dayOf(+m[1], +m[2], +m[3]) } : null;
  }
  const t = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!t) return null;
  const zone = t[7] ? "UTC" : resolveZone(p.params.TZID, fallbackZone);
  return { allDay: false, day: dayOf(+t[1], +t[2], +t[3]), secs: +t[4] * 3600 + +t[5] * 60 + +(t[6] ?? 0), zone };
}

function instantOf(w: When & { allDay: false }): number {
  if (w.zone === "UTC") return w.day * DAY_MS + w.secs * 1000;
  return instantForWallClock(isoOfDay(w.day), Math.floor(w.secs / 3600), Math.floor((w.secs % 3600) / 60), w.secs % 60, w.zone);
}

/** "PT1H30M", "P1D", "P2W" → milliseconds (negative durations are ignored). */
export function parseDuration(v: string): number | null {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m || v.trim() === "P" || v.trim() === "PT") return null;
  const [w, d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return (((w * 7 + d) * 24 + h) * 60 + min) * 60_000 + s * 1000;
}

// ---- Recurrence ----------------------------------------------------------------------------------

const WEEKDAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

export interface Rule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count?: number;
  /** Instant (ms) for a timed UNTIL, or a day number for a date-only one. */
  until?: { instant?: number; day?: number };
  byDay?: { n: number; wd: number }[];
  byMonthDay?: number[];
  byMonth?: number[];
  bySetPos?: number[];
  wkst: number;
}

const ints = (v: string | undefined) =>
  v
    ?.split(",")
    .map((x) => parseInt(x, 10))
    .filter((x) => Number.isFinite(x) && x !== 0);

export function parseRule(value: string, fallbackZone: string): Rule | null {
  const parts: Record<string, string> = {};
  for (const kv of value.split(";")) {
    const eq = kv.indexOf("=");
    if (eq > 0) parts[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1).toUpperCase();
  }
  const freq = parts.FREQ;
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return null;
  const rule: Rule = { freq, interval: Math.max(1, parseInt(parts.INTERVAL ?? "1", 10) || 1), wkst: WEEKDAYS[parts.WKST ?? "MO"] ?? 1 };
  if (parts.COUNT) rule.count = Math.max(0, parseInt(parts.COUNT, 10) || 0);
  if (parts.UNTIL) {
    const w = parseWhen({ name: "UNTIL", params: {}, value: parts.UNTIL }, fallbackZone);
    if (w) rule.until = w.allDay ? { day: w.day } : { instant: instantOf(w) };
  }
  if (parts.BYDAY) {
    rule.byDay = parts.BYDAY.split(",")
      .map((s) => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => ({ n: m[1] ? parseInt(m[1], 10) : 0, wd: WEEKDAYS[m[2]] }));
  }
  rule.byMonthDay = ints(parts.BYMONTHDAY);
  rule.byMonth = ints(parts.BYMONTH)?.filter((m) => m >= 1 && m <= 12);
  rule.bySetPos = ints(parts.BYSETPOS);
  return rule;
}

/** The days of one month a MONTHLY or YEARLY rule picks, earliest first. */
function monthDays(y: number, m: number, rule: Rule, startDom: number): number[] {
  const len = monthLength(y, m);
  const first = dayOf(y, m, 1);
  let doms: number[] | null = null;
  if (rule.byMonthDay?.length) {
    doms = rule.byMonthDay.map((v) => (v > 0 ? v : len + 1 + v)).filter((v) => v >= 1 && v <= len);
  }
  if (rule.byDay?.length) {
    const fromDays: number[] = [];
    for (const { n, wd } of rule.byDay) {
      const all: number[] = [];
      for (let dom = 1 + ((wd - weekday(first) + 7) % 7); dom <= len; dom += 7) all.push(dom);
      if (n === 0) fromDays.push(...all);
      else {
        const pick = n > 0 ? all[n - 1] : all[all.length + n];
        if (pick) fromDays.push(pick);
      }
    }
    doms = doms ? doms.filter((d) => fromDays.includes(d)) : fromDays;
  }
  if (!doms) doms = startDom <= len ? [startDom] : [];
  let days = [...new Set(doms)].sort((a, b) => a - b).map((dom) => first + dom - 1);
  if (rule.bySetPos?.length) {
    const picked = rule.bySetPos.map((p) => (p > 0 ? days[p - 1] : days[days.length + p])).filter((d) => d !== undefined);
    days = [...new Set(picked)].sort((a, b) => a - b);
  }
  return days;
}

/** Candidate days of the k-th period of a rule that starts on `start`, earliest first. */
function periodDays(rule: Rule, start: number, k: number): number[] {
  const s = ymd(start);
  switch (rule.freq) {
    case "DAILY": {
      const day = start + k * rule.interval;
      const { m, d } = ymd(day);
      if (rule.byDay?.length && !rule.byDay.some((b) => b.wd === weekday(day))) return [];
      if (rule.byMonth?.length && !rule.byMonth.includes(m)) return [];
      if (rule.byMonthDay?.length && !rule.byMonthDay.includes(d)) return [];
      return [day];
    }
    case "WEEKLY": {
      const weekStart = start - ((weekday(start) - rule.wkst + 7) % 7) + k * 7 * rule.interval;
      const wds = rule.byDay?.length ? rule.byDay.map((b) => b.wd) : [weekday(start)];
      const days = [...new Set(wds)].map((wd) => weekStart + ((wd - rule.wkst + 7) % 7)).sort((a, b) => a - b);
      return rule.byMonth?.length ? days.filter((d) => rule.byMonth!.includes(ymd(d).m)) : days;
    }
    case "MONTHLY": {
      const idx = s.y * 12 + (s.m - 1) + k * rule.interval;
      const y = Math.floor(idx / 12);
      const m = (idx % 12) + 1;
      if (rule.byMonth?.length && !rule.byMonth.includes(m)) return [];
      return monthDays(y, m, rule, s.d);
    }
    case "YEARLY": {
      const y = s.y + k * rule.interval;
      const months = rule.byMonth?.length ? [...rule.byMonth].sort((a, b) => a - b) : [s.m];
      return months.flatMap((m) => monthDays(y, m, rule, s.d));
    }
  }
}

// ---- Events ----------------------------------------------------------------------------------------

interface RawEvent {
  uid: string;
  /** The feed gave no UID, so `uid` is only a position in it and means nothing elsewhere. */
  unnamed: boolean;
  sequence: number;
  summary?: string;
  location?: string;
  status?: string;
  transparent: boolean;
  attendees: number;
  start: When;
  /** Exclusive end: ms after start for timed events, days for all-day ones. */
  length: number;
  rule?: Rule;
  exInstants: Set<number>;
  exDays: Set<number>;
  /** Set on a single moved or cancelled occurrence of a series. */
  recurrenceId?: When;
}

/** The VEVENTs of a feed, with anything unreadable (no start) left out. */
export function readEvents(text: string, fallbackZone: string): RawEvent[] {
  const out: RawEvent[] = [];
  const stack: string[] = [];
  let props: Prop[] | null = null;
  for (const line of unfold(text)) {
    if (!line) continue;
    const upper = line.toUpperCase();
    if (upper.startsWith("BEGIN:")) {
      const what = upper.slice(6).trim();
      stack.push(what);
      if (what === "VEVENT" && stack.length === 2) props = [];
      continue;
    }
    if (upper.startsWith("END:")) {
      const what = stack.pop();
      if (what === "VEVENT" && props) {
        const e = toEvent(props, fallbackZone, out.length);
        if (e) out.push(e);
        props = null;
        if (out.length >= MAX_VEVENTS) break;
      }
      continue;
    }
    // Only the event's own properties, not those of an alarm inside it.
    if (props && stack[stack.length - 1] === "VEVENT") {
      const p = parseLine(line);
      if (p) props.push(p);
    }
  }
  return out;
}

function toEvent(props: Prop[], fallbackZone: string, index: number): RawEvent | null {
  const get = (n: string) => props.find((p) => p.name === n);
  const dtstart = get("DTSTART");
  const start = dtstart ? parseWhen(dtstart, fallbackZone) : null;
  if (!start) return null;
  const dtend = get("DTEND");
  const end = dtend ? parseWhen(dtend, fallbackZone) : null;
  const dur = get("DURATION");
  let length: number;
  if (start.allDay) {
    const durMs = dur ? parseDuration(dur.value) : null;
    length = end && end.allDay ? end.day - start.day : durMs ? Math.max(1, Math.round(durMs / DAY_MS)) : 1;
    if (length < 1) length = 1;
  } else {
    const durMs = dur ? parseDuration(dur.value) : null;
    length = end && !end.allDay ? instantOf(end) - instantOf(start) : durMs ?? 0;
    if (length < 0) length = 0;
  }
  const exInstants = new Set<number>();
  const exDays = new Set<number>();
  for (const p of props.filter((q) => q.name === "EXDATE")) {
    for (const v of p.value.split(",")) {
      const w = parseWhen({ ...p, value: v }, fallbackZone);
      if (!w) continue;
      if (w.allDay) exDays.add(w.day);
      else exInstants.add(instantOf(w));
    }
  }
  const rrule = get("RRULE");
  const rid = get("RECURRENCE-ID");
  const text = (n: string) => {
    const p = get(n);
    const v = p ? unescapeText(p.value).trim() : "";
    return v || undefined;
  };
  return {
    uid: text("UID") ?? `ical-${index}`,
    unnamed: !text("UID"),
    sequence: Number.parseInt(get("SEQUENCE")?.value ?? "", 10) || 0,
    summary: text("SUMMARY"),
    location: text("LOCATION"),
    status: get("STATUS")?.value.trim().toUpperCase(),
    transparent: get("TRANSP")?.value.trim().toUpperCase() === "TRANSPARENT",
    attendees: props.filter((p) => p.name === "ATTENDEE").length,
    start,
    length,
    rule: rrule ? parseRule(rrule.value, fallbackZone) ?? undefined : undefined,
    exInstants,
    exDays,
    recurrenceId: rid ? parseWhen(rid, fallbackZone) ?? undefined : undefined,
  };
}

const keyOf = (w: When) => (w.allDay ? `d${w.day}` : `t${instantOf(w)}`);

export interface Window {
  /** First and last local day to cover, inclusive ("YYYY-MM-DD"). */
  fromIso: string;
  toIso: string;
  /** The same range as instants: [from, to). */
  fromMs: number;
  toMs: number;
}

/**
 * Every occurrence of every event that touches the window, as Google-shaped events with no
 * calendar id (so the page treats them as read-only). Capped at `maxOut`.
 */
export function expandEvents(events: RawEvent[], win: Window, maxOut = 2000): GCalEvent[] {
  const fromDay = dayOfIso(win.fromIso);
  const toDay = dayOfIso(win.toIso) + 1; // exclusive
  // Single occurrences moved or cancelled, per series.
  const overridden = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.recurrenceId) continue;
    const set = overridden.get(e.uid) ?? new Set<string>();
    set.add(keyOf(e.recurrenceId));
    overridden.set(e.uid, set);
  }

  const out: GCalEvent[] = [];
  const emit = (e: RawEvent, start: When) => {
    if (out.length >= maxOut) return;
    const g: GCalEvent = {
      id: `${e.uid}@${keyOf(start)}`,
      iCalUID: e.unnamed ? undefined : e.uid,
      sequence: e.sequence,
      summary: e.summary,
      location: e.location,
      status: "confirmed",
      start: { date: "" },
      end: { date: "" },
    };
    // Which occurrence of the series this is, wherever it was moved to.
    const first = e.recurrenceId ?? (e.rule ? start : undefined);
    if (first) g.originalStartTime = first.allDay ? { date: isoOfDay(first.day) } : { dateTime: new Date(instantOf(first)).toISOString() };
    if (e.transparent) g.transparency = "transparent";
    if (e.attendees > 1) g.attendees = Array.from({ length: e.attendees }, () => ({}));
    if (start.allDay) {
      g.start = { date: isoOfDay(start.day) };
      g.end = { date: isoOfDay(start.day + e.length) };
    } else {
      const s = instantOf(start);
      g.start = { dateTime: new Date(s).toISOString() };
      g.end = { dateTime: new Date(s + e.length).toISOString() };
    }
    out.push(g);
  };
  /** Does this occurrence touch the window? */
  const touches = (e: RawEvent, start: When) => {
    if (start.allDay) return start.day < toDay && start.day + e.length > fromDay;
    const s = instantOf(start);
    return s < win.toMs && s + Math.max(e.length, 1) > win.fromMs;
  };
  /** Past the window: no later occurrence can touch it. */
  const after = (start: When) => (start.allDay ? start.day >= toDay : instantOf(start) >= win.toMs);

  for (const e of events) {
    if (e.status === "CANCELLED") continue;
    if (!e.rule || e.recurrenceId) {
      if (touches(e, e.start)) emit(e, e.start);
      continue;
    }
    const rule = e.rule;
    const skip = overridden.get(e.uid);
    // How many days one occurrence can reach, so ones well before the window skip the zone math.
    const spanDays = e.start.allDay ? e.length : Math.ceil(e.length / DAY_MS) + 1;
    const untilDay = rule.until?.day;
    const untilMs = rule.until?.instant;
    let n = 0;
    let steps = 0;
    outer: for (let k = 0; steps < MAX_STEPS; k++) {
      steps++;
      for (const day of periodDays(rule, e.start.day, k)) {
        if (day < e.start.day) continue;
        const occ: When = e.start.allDay ? { allDay: true, day } : { ...e.start, day };
        n++;
        if (rule.count !== undefined && n > rule.count) break outer;
        if (untilDay !== undefined && day > untilDay) break outer;
        // Wall-clock days and UTC days differ by under a day: one day of slack each way.
        if (day > toDay + 1) break outer;
        if (day + spanDays < fromDay - 1) {
          if (untilMs !== undefined && (day - 1) * DAY_MS > untilMs) break outer;
          continue;
        }
        if (untilMs !== undefined && (occ.allDay ? day * DAY_MS : instantOf(occ)) > untilMs) break outer;
        if (after(occ)) break outer;
        if (!touches(e, occ)) continue;
        if (occ.allDay ? e.exDays.has(day) : e.exInstants.has(instantOf(occ)) || e.exDays.has(day)) continue;
        if (skip?.has(keyOf(occ))) continue;
        emit(e, occ);
      }
    }
  }
  return out;
}

/** A whole feed → the events that touch the window. */
export function eventsFromIcs(text: string, win: Window, fallbackZone: string): GCalEvent[] {
  return expandEvents(readEvents(text, fallbackZone), win);
}
