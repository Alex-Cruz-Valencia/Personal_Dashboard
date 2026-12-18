/**
 * Small pieces of state that should follow you from laptop to iPad: rows marked read or turned into
 * a task, hidden banners and readouts, the review prompts' "Later", the closed day, Clarify skips.
 * Pure, so the store, the route, the browser and the tests share it.
 *
 * Every entry is a namespace, an id and a value: a return time (epoch ms), a short slot string, or
 * null for "taken back". Ids are message, event or task ids, never text anyone wrote; keys that
 * might carry an event's name are hashed in the browser first (`hashKey`). The newest write wins:
 * `t` is when the server took it, so devices with drifting clocks still agree.
 */

export type SharedNs = "snoozed" | "banners" | "upnext" | "review" | "weekly" | "dayclosed" | "clarify";

export type SharedValue = number | string | null;

export interface SharedEntry {
  v: SharedValue;
  /** Server time of the write (epoch ms). */
  t: number;
}

/** `${ns}|${id}` → entry. */
export type SharedEntries = Record<string, SharedEntry>;

export interface SharedSnapshot {
  entries: SharedEntries;
  /** Server time the snapshot was read; 0 when there's no store (demo, or the read failed). */
  at: number;
}

export const EMPTY_SHARED: SharedSnapshot = { entries: {}, at: 0 };

const DAY = 86_400_000;
/** A "taken back" entry is kept this long, so a device that was asleep still hears of it. */
export const TOMBSTONE_MS = 3 * DAY;
export const MAX_ENTRIES = 1500;

type Rule =
  /** Value is a return time; the entry ends with it. */
  | { kind: "until"; maxAhead: number }
  /** Value is a short string matching `pattern`; the entry lasts `keep` after its write. */
  | { kind: "text"; pattern: RegExp; keep: number };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const SHARED_RULES: Record<SharedNs, Rule> = {
  /** Messages marked read, made into a task, "Wait a day", Waiting on "Done": hide id → until. */
  snoozed: { kind: "until", maxAhead: 31 * DAY },
  /** All-day banners hidden from the day calendar (hashed keys). */
  banners: { kind: "until", maxAhead: 91 * DAY },
  /** Calendar readouts closed with × (hashed keys). */
  upnext: { kind: "until", maxAhead: 3 * DAY },
  /** The day review banner's "Later": the `<date>:<mode>` slot it was put off for. */
  review: { kind: "text", pattern: /^\d{4}-\d{2}-\d{2}:[a-z]{1,12}$/, keep: 3 * DAY },
  /** The weekly review prompt's slot (put off or finished). */
  weekly: { kind: "text", pattern: /^[0-9A-Za-z:_-]{1,40}$/, keep: 15 * DAY },
  /** The day closed with the night review. */
  dayclosed: { kind: "text", pattern: ISO, keep: 3 * DAY },
  /** Clarify items skipped until a day: item id → first day it shows again. */
  clarify: { kind: "text", pattern: ISO, keep: 8 * DAY },
};

export const SHARED_NAMESPACES = Object.keys(SHARED_RULES) as SharedNs[];

export const isSharedNs = (v: unknown): v is SharedNs => typeof v === "string" && v in SHARED_RULES;

/** Ids are message/event/task ids or hashes: no spaces, nothing that reads as text. */
export function validSharedId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9:._%@=+-]{0,199}$/.test(v);
}

export const entryKey = (ns: SharedNs, id: string) => `${ns}|${id}`;

export function splitKey(key: string): { ns: SharedNs; id: string } | null {
  const bar = key.indexOf("|");
  const ns = key.slice(0, bar);
  const id = key.slice(bar + 1);
  return bar > 0 && isSharedNs(ns) && validSharedId(id) ? { ns, id } : null;
}

/** A value fit for that namespace at `now`, else undefined (null is always fine: it takes one back). */
export function validValue(ns: SharedNs, v: unknown, now: number): SharedValue | undefined {
  if (v === null) return null;
  const rule = SHARED_RULES[ns];
  if (rule.kind === "until") {
    return typeof v === "number" && Number.isFinite(v) && v > now && v - now <= rule.maxAhead ? Math.round(v) : undefined;
  }
  return typeof v === "string" && rule.pattern.test(v) ? v : undefined;
}

/** When an entry stops mattering: its return time, or a while after its write. */
export function expiresAt(ns: SharedNs, e: SharedEntry): number {
  if (e.v === null) return e.t + TOMBSTONE_MS;
  const rule = SHARED_RULES[ns];
  return rule.kind === "until" ? (e.v as number) : e.t + rule.keep;
}

/**
 * A stored or fetched map back into shape: valid keys and values, nothing expired, at most
 * `MAX_ENTRIES` (the oldest writes dropped first). Values aren't re-checked against "ahead of now"
 * here, only their type: an until that has passed is simply expired.
 */
export function cleanShared(raw: unknown, now: number): SharedEntries {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const kept: [string, SharedEntry][] = [];
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const parts = splitKey(key);
    let e: unknown = val;
    if (typeof e === "string") {
      try {
        e = JSON.parse(e);
      } catch {
        continue;
      }
    }
    if (!parts || !e || typeof e !== "object") continue;
    const { v, t } = e as { v?: unknown; t?: unknown };
    if (typeof t !== "number" || !Number.isFinite(t) || t > now + DAY) continue;
    const rule = SHARED_RULES[parts.ns];
    const typed =
      v === null ||
      (rule.kind === "until" ? typeof v === "number" && Number.isFinite(v) : typeof v === "string" && rule.pattern.test(v));
    if (!typed) continue;
    const entry = { v: v as SharedValue, t };
    if (expiresAt(parts.ns, entry) <= now) continue;
    kept.push([key, entry]);
  }
  kept.sort((a, b) => b[1].t - a[1].t);
  return Object.fromEntries(kept.slice(0, MAX_ENTRIES));
}

export interface SharedWrite {
  ns: SharedNs;
  id: string;
  v: SharedValue;
}

/** A posted batch: `{ writes: [{ ns, id, v }] }`, at most 50, each checked. Null when any is wrong. */
export function parseWrites(body: unknown, now: number): SharedWrite[] | null {
  const list = (body as { writes?: unknown } | null)?.writes;
  if (!Array.isArray(list) || list.length === 0 || list.length > 50) return null;
  const out: SharedWrite[] = [];
  for (const w of list) {
    const { ns, id, v } = (w ?? {}) as { ns?: unknown; id?: unknown; v?: unknown };
    if (!isSharedNs(ns) || !validSharedId(id)) return null;
    const value = validValue(ns, v, now);
    if (value === undefined) return null;
    out.push({ ns, id, v: value });
  }
  return out;
}

/** Writes applied to a map, each stamped with the server's `now`. */
export function applyWrites(entries: SharedEntries, writes: SharedWrite[], now: number): SharedEntries {
  const next = { ...entries };
  for (const w of writes) next[entryKey(w.ns, w.id)] = { v: w.v, t: now };
  return cleanShared(next, now);
}

/** A write this browser made: `sent` is the server's stamp once it has taken it. */
export interface LocalWrite {
  v: SharedValue;
  /** Client time of the click, for tidying up. */
  at: number;
  /** Server stamp once acknowledged; absent while pending. */
  sent?: number;
  /** The server can't keep it (demo, no store): it stays in this browser only. */
  localOnly?: boolean;
}

export type LocalWrites = Record<string, LocalWrite>;

/** How long an acknowledged write still overrides a snapshot, in case that snapshot was read before it. */
export const ACK_KEEP_MS = 10 * 60_000;

/**
 * What this browser should go by: the server's entries, with this browser's own writes on top
 * where the server hasn't seen them yet (pending, local-only) or the snapshot predates them.
 */
export function overlay(server: SharedEntries, local: LocalWrites): Record<string, SharedValue> {
  const out: Record<string, SharedValue> = {};
  for (const [k, e] of Object.entries(server)) out[k] = e.v;
  for (const [k, w] of Object.entries(local)) {
    const s = server[k];
    if (w.sent === undefined || w.localOnly || !s || s.t < w.sent) out[k] = w.v;
  }
  return out;
}

/** Local writes worth keeping: pending ones, local-only ones still live, acknowledged ones not yet in a snapshot. */
export function tidyLocal(local: LocalWrites, server: SharedEntries, now: number): LocalWrites {
  const out: LocalWrites = {};
  for (const [k, w] of Object.entries(local)) {
    const parts = splitKey(k);
    if (!parts) continue;
    const alive = w.v === null ? now - w.at < TOMBSTONE_MS : expiresAt(parts.ns, { v: w.v, t: w.at }) > now;
    if (!alive) continue;
    if (w.sent === undefined || w.localOnly) {
      out[k] = w;
      continue;
    }
    const s = server[k];
    if ((!s || s.t < w.sent) && now - w.at < ACK_KEEP_MS) out[k] = w;
  }
  return out;
}

/** The values of one namespace, id → value, without the taken-back ones. */
export function valuesOf(all: Record<string, SharedValue>, ns: SharedNs): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const prefix = `${ns}|`;
  for (const [k, v] of Object.entries(all)) if (k.startsWith(prefix) && v !== null) out[k.slice(prefix.length)] = v;
  return out;
}

/**
 * A short, stable hash for keys that might carry an event's name (a banner or readout of an event
 * without an id), so only the hash leaves the browser. cyrb53; not for secrets, just for not
 * storing titles.
 */
export function hashKey(key: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const ch = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}
