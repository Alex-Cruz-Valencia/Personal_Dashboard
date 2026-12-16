/**
 * "Later" on a message: when it comes back, and what's remembered meanwhile. Pure, so the browser,
 * the route and the tests share it.
 *
 * A snooze is a row's hide id and the time it returns (epoch ms), nothing else: no sender, subject
 * or text. They're kept server-side (`later-store.ts`) so phone and laptop agree. A snooze that has
 * run out stays a while longer, so the row can come back marked "Back from Later". Nothing here
 * touches Gmail or Slack.
 */

export type LaterPreset = "afternoon" | "tonight" | "morning" | "nextweek";

/** In picker order. Tomorrow morning is the one-click default. */
export const LATER_PRESETS: LaterPreset[] = ["afternoon", "tonight", "morning", "nextweek"];
export const DEFAULT_PRESET: LaterPreset = "morning";

const PRESET_NAME: Record<LaterPreset, string> = {
  afternoon: "This afternoon",
  tonight: "Tonight",
  morning: "Tomorrow morning",
  nextweek: "Next week",
};
export const presetName = (p: LaterPreset) => PRESET_NAME[p];

/** Local hours the presets aim for. Tomorrow morning and next week use the day's start instead. */
export const AFTERNOON_HOUR = 13;
export const TONIGHT_HOUR = 19;

/** The returned tag stays this long after a snooze ends (or until the row is dealt with). */
export const RETURN_KEEP_MS = 2 * 86_400_000;
/** The furthest a snooze may reach: next week is at most eight days off. */
export const MAX_AHEAD_MS = 9 * 86_400_000;
export const MAX_SNOOZES = 300;

export type LaterMap = Record<string, number>;

/** A row's hide id: a Gmail message id or a `<channel>:<id>` key. Nothing that could carry text. */
export function validLaterKey(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9:._-]{0,159}$/.test(v);
}

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  /** 0 = Sunday. */
  wd: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The wall clock in `timeZone` at `ms`. An unknown zone falls back to UTC rather than throwing. */
function wallAt(ms: number, timeZone: string): Wall {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    }).formatToParts(new Date(ms));
  } catch {
    return wallAt(ms, "UTC");
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    y: Number(get("year")),
    mo: Number(get("month")),
    d: Number(get("day")),
    h: Number(get("hour")) % 24,
    mi: Number(get("minute")),
    wd: WEEKDAYS.indexOf(get("weekday")),
  };
}

/** Epoch ms of a wall-clock time in `timeZone` (day overflow allowed: d = 32 is next month). */
function wallToMs(y: number, mo: number, d: number, hour: number, timeZone: string): number {
  const h = Math.floor(hour);
  const mi = Math.round((hour - h) * 60);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // The zone's offset near that moment, checked twice so a DST change in between settles.
  const offset = (ms: number) => {
    const w = wallAt(ms, timeZone);
    return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) - Math.floor(ms / 60_000) * 60_000;
  };
  let guess = asUtc - offset(asUtc);
  guess = asUtc - offset(guess);
  return guess;
}

/** Decimal local hour now. */
const hourOf = (w: Wall) => w.h + w.mi / 60;

/**
 * Whether a preset still makes sense now: "This afternoon" only before noon, "Tonight" only before
 * 5pm. Tomorrow and next week always do.
 */
export function presetOffered(p: LaterPreset, now: number, timeZone: string): boolean {
  const h = hourOf(wallAt(now, timeZone));
  if (p === "afternoon") return h < 12;
  if (p === "tonight") return h < 17;
  return true;
}

/** The presets to show now, in order. */
export function offeredPresets(now: number, timeZone: string): LaterPreset[] {
  return LATER_PRESETS.filter((p) => presetOffered(p, now, timeZone));
}

/**
 * When a preset brings the row back, in epoch ms.
 * - This afternoon: today at 1pm. Tonight: today at 7pm (if either has passed, tomorrow's).
 * - Tomorrow morning: tomorrow at `dayStart` (the dashboard's day start).
 * - Next week: next Monday at `dayStart` (a week on Monday when today is Monday).
 */
export function laterUntil(p: LaterPreset, now: number, timeZone: string, dayStart: number): number {
  const w = wallAt(now, timeZone);
  const start = Number.isFinite(dayStart) ? Math.min(Math.max(dayStart, 0), 23) : 7;
  const at = (dayOffset: number, hour: number) => wallToMs(w.y, w.mo, w.d + dayOffset, hour, timeZone);
  switch (p) {
    case "afternoon":
    case "tonight": {
      const hour = p === "afternoon" ? AFTERNOON_HOUR : TONIGHT_HOUR;
      const today = at(0, hour);
      return today > now ? today : at(1, hour);
    }
    case "morning":
      return at(1, start);
    case "nextweek": {
      // Days until next Monday: Sunday → 1, Monday → 7, Saturday → 2.
      const ahead = ((8 - w.wd) % 7) || 7;
      return at(ahead, start);
    }
  }
}

/** "1:00pm" / "7:00am", or "13:00" with the 24-hour clock. */
function clock(w: Wall, use24: boolean): string {
  if (use24) return `${String(w.h).padStart(2, "0")}:${String(w.mi).padStart(2, "0")}`;
  const ampm = w.h >= 12 ? "pm" : "am";
  const h12 = w.h % 12 === 0 ? 12 : w.h % 12;
  return `${h12}:${String(w.mi).padStart(2, "0")}${ampm}`;
}

/**
 * When it comes back, in words, for the toast and the picker: "this afternoon at 1:00pm",
 * "tonight at 7:00pm", "tomorrow at 7:00am", "Monday at 7:00am", "Mon Dec 28 at 7:00am".
 */
export function returnWhen(until: number, now: number, timeZone: string, use24 = false): string {
  const a = wallAt(now, timeZone);
  const b = wallAt(until, timeZone);
  const days = Math.round((Date.UTC(b.y, b.mo - 1, b.d) - Date.UTC(a.y, a.mo - 1, a.d)) / 86_400_000);
  const time = clock(b, use24);
  if (days <= 0) return b.h >= 17 ? `tonight at ${time}` : b.h >= 12 ? `this afternoon at ${time}` : `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][b.wd];
  if (days < 7) return `${day} at ${time}`;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][b.mo - 1];
  return `${day.slice(0, 3)} ${month} ${b.d} at ${time}`;
}

/** The toast: "Back tomorrow at 7:00am: Sam Lee". */
export function laterToast(who: string, until: number, now: number, timeZone: string, use24 = false): string {
  return `Back ${returnWhen(until, now, timeZone, use24)}: ${who}`;
}

/** Still hidden: the return time is ahead. */
export const isSnoozed = (map: LaterMap, key: string, now: number) => (map[key] ?? 0) > now;

/** Back from Later: its time has come, recently enough that the row should say so. */
export const isReturned = (map: LaterMap, key: string, now: number) => {
  const until = map[key];
  return until !== undefined && until <= now && now - until < RETURN_KEEP_MS;
};

/**
 * A stored or posted map back into shape: valid keys, finite times, nothing past its return tag,
 * nothing absurdly far ahead, and at most `MAX_SNOOZES` (the soonest-returning dropped last).
 */
export function cleanLater(raw: unknown, now: number): LaterMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const kept = Object.entries(raw as Record<string, unknown>).flatMap(([k, v]) => {
    const n = typeof v === "string" ? Number(v) : v;
    return validLaterKey(k) && typeof n === "number" && Number.isFinite(n) && now - n < RETURN_KEEP_MS && n - now <= MAX_AHEAD_MS
      ? [[k, n] as const]
      : [];
  });
  kept.sort((x, y) => y[1] - x[1]);
  return Object.fromEntries(kept.slice(0, MAX_SNOOZES));
}

/** A posted return time: ahead of now and within reach, else null. */
export function validUntil(v: unknown, now: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > now && v - now <= MAX_AHEAD_MS ? Math.round(v) : null;
}

/** The soonest return still ahead, so the page can bring that row back on time; null when none. */
export function nextReturn(map: LaterMap, now: number): number | null {
  const ahead = Object.values(map).filter((t) => t > now);
  return ahead.length ? Math.min(...ahead) : null;
}
