/**
 * "Since you last looked": what changed while the page was out of sight. Pure, so it runs the same
 * on server and client and is easy to test.
 *
 * The browser keeps one small snapshot (localStorage `dashboard_last_look`): when the page was last
 * visible and short hashes of the ids it showed (messages, events with their times, open tasks).
 * Never names, subjects, previews or any other content: an event's start and end are the only values
 * kept, so a move can be told from an edit nobody sees here.
 */

export const LAST_LOOK_KEY = "dashboard_last_look";
/** Away at least this long before the line shows; a quick tab switch isn't "coming back". */
export const LAST_LOOK_AFTER_MS = 30 * 60_000;
/** Older than this and the comparison says more about the week than about "since you looked". */
export const LAST_LOOK_MAX_MS = 3 * 24 * 60 * 60_000;
/** A cap so a huge inbox can't grow the snapshot without bound. */
const MAX_IDS = 400;

export interface LookSnapshot {
  v: 1;
  /** Epoch ms of the last moment the page was seen. */
  at: number;
  /** The dashboard's day (`today.iso`), since events and tasks only compare within one day. */
  day: string;
  /** Hashed message keys. Missing = that slice wasn't live, so it isn't compared. */
  messages?: string[];
  /** Hashed event key → "start-end" in decimal hours. */
  events?: Record<string, string>;
  /** Hashed ids of open tasks. */
  tasks?: string[];
}

/** FNV-1a, 32-bit, in base 36: short and one-way enough that the snapshot holds no readable ids. */
export function hashId(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export interface LookInput {
  at: number;
  day: string;
  /** Message keys, or null when messages aren't live. */
  messages: string[] | null;
  /** Today's timed events, or null when the calendar isn't live. `key` is the event id, or name + start for one without. */
  events: { key: string; start: number; end: number }[] | null;
  /** Open task ids, or null when tasks aren't live. */
  tasks: string[] | null;
}

const round = (h: number) => Math.round(h * 60) / 60;

export function takeSnapshot(input: LookInput): LookSnapshot {
  const snap: LookSnapshot = { v: 1, at: input.at, day: input.day };
  if (input.messages) snap.messages = [...new Set(input.messages.map(hashId))].slice(0, MAX_IDS);
  if (input.events) {
    snap.events = {};
    for (const e of input.events.slice(0, MAX_IDS)) snap.events[hashId(e.key)] = `${round(e.start)}-${round(e.end)}`;
  }
  if (input.tasks) snap.tasks = [...new Set(input.tasks.map(hashId))].slice(0, MAX_IDS);
  return snap;
}

/** Reads a stored snapshot, or null when it's missing, from another version or malformed. */
export function parseSnapshot(raw: string | null): LookSnapshot | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<LookSnapshot>;
    if (!o || o.v !== 1 || typeof o.at !== "number" || !Number.isFinite(o.at) || typeof o.day !== "string") return null;
    const strings = (a: unknown) => (Array.isArray(a) && a.every((x) => typeof x === "string") ? (a as string[]) : undefined);
    const events =
      o.events && typeof o.events === "object" && !Array.isArray(o.events) && Object.values(o.events).every((x) => typeof x === "string")
        ? (o.events as Record<string, string>)
        : undefined;
    return { v: 1, at: o.at, day: o.day, messages: strings(o.messages), events, tasks: strings(o.tasks) };
  } catch {
    return null;
  }
}

/** Away long enough (and not so long that it means nothing) for the line to show. */
export function cameBack(before: LookSnapshot | null, nowMs: number): boolean {
  if (!before) return false;
  const away = nowMs - before.at;
  return away >= LAST_LOOK_AFTER_MS && away <= LAST_LOOK_MAX_MS;
}

export interface LookChanges {
  newMessages: number;
  newEvents: number;
  movedEvents: number;
  goneEvents: number;
  /** Open tasks that left the list: done, or moved off today. The snapshot can't tell which. */
  tasksGone: number;
  newTasks: number;
  /** Which slices were compared at all; when none were, there's nothing honest to say. */
  compared: number;
}

/**
 * What changed between two snapshots. A slice is compared only when both sides have it. Events and
 * tasks are compared only within one day: yesterday's calendar against today's isn't a change.
 */
export function diffSnapshots(before: LookSnapshot, now: LookSnapshot): LookChanges {
  const out: LookChanges = { newMessages: 0, newEvents: 0, movedEvents: 0, goneEvents: 0, tasksGone: 0, newTasks: 0, compared: 0 };
  if (before.messages && now.messages) {
    out.compared++;
    const was = new Set(before.messages);
    out.newMessages = now.messages.filter((m) => !was.has(m)).length;
  }
  const sameDay = before.day === now.day;
  if (sameDay && before.events && now.events) {
    out.compared++;
    for (const [k, when] of Object.entries(now.events)) {
      const prev = before.events[k];
      if (prev === undefined) out.newEvents++;
      else if (prev !== when) out.movedEvents++;
    }
    out.goneEvents = Object.keys(before.events).filter((k) => !(k in now.events!)).length;
  }
  if (sameDay && before.tasks && now.tasks) {
    out.compared++;
    const was = new Set(before.tasks);
    const is = new Set(now.tasks);
    out.tasksGone = before.tasks.filter((t) => !is.has(t)).length;
    out.newTasks = now.tasks.filter((t) => !was.has(t)).length;
  }
  return out;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "Since 2:10: 2 new messages, 1 event moved, 3 tasks done or moved." or "Since 2:10: nothing new."
 * `since` is the clock time of the last look, formatted the way the page formats times.
 * Null when nothing could be compared.
 */
export function sinceLine(changes: LookChanges, since: string): string | null {
  if (changes.compared === 0) return null;
  const parts: string[] = [];
  if (changes.newMessages) parts.push(count(changes.newMessages, "new message", "new messages"));
  if (changes.newEvents) parts.push(count(changes.newEvents, "new event", "new events"));
  if (changes.movedEvents) parts.push(count(changes.movedEvents, "event moved", "events moved"));
  if (changes.goneEvents) parts.push(count(changes.goneEvents, "event gone", "events gone"));
  if (changes.tasksGone) parts.push(count(changes.tasksGone, "task done or moved", "tasks done or moved"));
  if (changes.newTasks) parts.push(count(changes.newTasks, "new task", "new tasks"));
  return parts.length ? `Since ${since}: ${parts.join(", ")}.` : `Since ${since}: nothing new.`;
}
