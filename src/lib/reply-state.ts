"use client";

/**
 * Which replies are hidden from the dashboard right now, shared by the reply
 * list, the attention strip, Messages and its popovers.
 * - cleared: archived or moved this session (optimistic; the page refresh
 *   reconciles it with Gmail).
 * - snoozed ("Wait a day", and rows marked read or made into a task): hidden
 *   for a while, on every device (`lib/shared-client.ts`, namespace "snoozed"). Slack's own
 *   search can't tell a read message from an unread one, so this is what keeps a row marked
 *   read off the iPad too.
 * - later (Messages' "Later" picker): hidden until a chosen time, kept on the
 *   server (`/api/messages/later`) so every device agrees, with a copy in this
 *   browser so the page hides it at once and the demo still works. Once the time
 *   comes the row is back, marked "Back from Later" for a while (`lib/later.ts`).
 * Nothing here is written to Gmail or Slack.
 */

import { useSyncExternalStore } from "react";
import { cleanLater, isReturned, nextReturn, type LaterMap } from "./later";
import { importLegacy, putShared, sharedValues, subscribeShared } from "./shared-client";

/** Where snoozes lived before they were shared; read once, moved over, then removed. */
const LEGACY_KEY = "dashboard_snoozed";
const LATER_KEY = "dashboard_later";
export const SNOOZE_HOURS = 24;
/** How often an open, visible page asks the server what other devices put off. */
const SYNC_MS = 2 * 60_000;

interface State {
  snoozed: Record<string, number>;
  cleared: ReadonlySet<string>;
  later: LaterMap;
  /** Later keys this browser holds that the server doesn't (sample rows, a write that failed). */
  localOnly: ReadonlySet<string>;
  /** cleared + still-snoozed + still-later ids, recomputed when the state changes or a snooze ends. */
  hidden: ReadonlySet<string>;
  /** Ids whose Later has just ended: shown again, marked. */
  returned: ReadonlySet<string>;
}

const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY: State = { snoozed: {}, cleared: EMPTY_SET, later: {}, localOnly: EMPTY_SET, hidden: EMPTY_SET, returned: EMPTY_SET };

let state: State | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function make(p: Pick<State, "snoozed" | "cleared" | "later" | "localOnly">): State {
  const now = Date.now();
  const stillLater = Object.keys(p.later).filter((k) => p.later[k] > now);
  const snoozed = Object.keys(p.snoozed).filter((k) => p.snoozed[k] > now);
  return {
    ...p,
    hidden: new Set([...p.cleared, ...snoozed, ...stillLater]),
    returned: new Set(Object.keys(p.later).filter((k) => isReturned(p.later, k, now))),
  };
}

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: it still works for this page view */
  }
}

/** The shared snoozes still ahead, as numbers. */
function readSnoozed(): Record<string, number> {
  const now = Date.now();
  return Object.fromEntries(
    Object.entries(sharedValues("snoozed")).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > now),
  );
}

/** Once: snoozes this browser kept before they were shared go to the server too. */
function moveLegacy() {
  const parsed = readJson(LEGACY_KEY);
  if (!parsed || typeof parsed !== "object") return;
  const now = Date.now();
  importLegacy(
    "snoozed",
    Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > now)),
  );
  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* private mode */
  }
}

function readLaterCopy(): { later: LaterMap; localOnly: Set<string> } {
  const raw = (readJson(LATER_KEY) ?? {}) as { later?: unknown; localOnly?: unknown };
  const later = cleanLater(raw.later, Date.now());
  const localOnly = new Set(Array.isArray(raw.localOnly) ? raw.localOnly.filter((k): k is string => typeof k === "string" && k in later) : []);
  return { later, localOnly };
}

function saveLaterCopy(s: Pick<State, "later" | "localOnly">) {
  writeJson(LATER_KEY, { later: s.later, localOnly: [...s.localOnly] });
}

function current(): State {
  if (!state) state = make({ snoozed: readSnoozed(), cleared: new Set(), ...readLaterCopy() });
  return state;
}

/** Another device's snooze (or this one's, acknowledged) changed the shared copy. */
function onShared() {
  if (!state) return;
  const snoozed = readSnoozed();
  if (sameMap(snoozed, state.snoozed)) return;
  set(make({ ...state, snoozed }));
}

function sameMap(a: Record<string, number>, b: Record<string, number>) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** Wakes the page when the next Later runs out, so that row comes back on time, not on reload. */
function schedule(s: State) {
  if (typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = null;
  const next = nextReturn({ ...s.later, ...s.snoozed }, Date.now());
  if (next === null) return;
  // Timers clamp near 24.8 days; an hour at most keeps them honest after a laptop sleeps.
  const wait = Math.min(Math.max(next - Date.now() + 500, 1000), 3_600_000);
  timer = setTimeout(() => {
    const c = current();
    set(make(c));
  }, wait);
}

function set(next: State) {
  state = next;
  schedule(next);
  listeners.forEach((l) => l());
}

/** Hide a row for `hours`, here at once and on every device (nothing changes in Gmail or Slack). */
export function snoozeReply(id: string, hours = SNOOZE_HOURS) {
  const s = current();
  const until = Date.now() + hours * 3_600_000;
  set(make({ ...s, snoozed: { ...s.snoozed, [id]: until } }));
  putShared("snoozed", id, until);
}

export function unsnoozeReply(id: string) {
  const s = current();
  const snoozed = Object.fromEntries(Object.entries(s.snoozed).filter(([k]) => k !== id));
  set(make({ ...s, snoozed }));
  putShared("snoozed", id, null);
}

export function hideReply(id: string) {
  const s = current();
  set(make({ ...s, cleared: new Set(s.cleared).add(id) }));
}

export function showReply(id: string) {
  const s = current();
  const cleared = new Set(s.cleared);
  cleared.delete(id);
  set(make({ ...s, cleared }));
}

async function postLater(key: string, until: number | null): Promise<boolean> {
  try {
    const res = await fetch("/api/messages/later", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, until }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function putLater(id: string, until: number | null, localOnly: boolean) {
  const s = current();
  const later = { ...s.later };
  if (until === null) delete later[id];
  else later[id] = until;
  const local = new Set(s.localOnly);
  if (localOnly && until !== null) local.add(id);
  else local.delete(id);
  const next = make({ ...s, later, localOnly: local });
  saveLaterCopy(next);
  set(next);
}

/**
 * Put a row off until `until` (epoch ms). Hidden here at once; `sync` also tells the server, so
 * other devices hide it too. A failed write keeps it on this device rather than losing it.
 */
export async function laterReply(id: string, until: number, sync = true): Promise<void> {
  putLater(id, until, !sync);
  if (sync && !(await postLater(id, until))) putLater(id, until, true);
}

/** Undo a Later: the row is back now, unmarked, on every device. */
export async function cancelLater(id: string): Promise<void> {
  const wasLocal = current().localOnly.has(id);
  putLater(id, null, false);
  if (!wasLocal) await postLater(id, null);
}

/** Take the server's snoozes (other devices' included), keeping what only this browser holds. */
export async function syncLater(): Promise<void> {
  try {
    const res = await fetch("/api/messages/later", { cache: "no-store" });
    if (!res.ok) return; // the demo has no store; this browser's copy stands
    const server = cleanLater(((await res.json()) as { later?: unknown }).later, Date.now());
    const s = current();
    const later: LaterMap = { ...server };
    for (const k of s.localOnly) if (s.later[k] !== undefined) later[k] = s.later[k];
    const next = make({ ...s, later });
    saveLaterCopy(next);
    set(next);
  } catch {
    /* offline: keep what's here */
  }
}

let syncing: ReturnType<typeof setInterval> | null = null;
let unshared: (() => void) | null = null;
const onVisible = () => {
  if (document.visibilityState === "visible") void syncLater();
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1 && typeof window !== "undefined") {
    void syncLater();
    document.addEventListener("visibilitychange", onVisible);
    syncing = setInterval(onVisible, SYNC_MS);
    unshared = subscribeShared(onShared);
    moveLegacy();
    schedule(current());
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisible);
      if (syncing) clearInterval(syncing);
      syncing = null;
      unshared?.();
      unshared = null;
    }
  };
}

/** Ids to leave out of every reply view. Empty during server render and hydration. */
export function useHiddenReplyIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, current, () => EMPTY).hidden;
}

/** Ids back from Later, for the row's tag. Empty during server render and hydration. */
export function useReturnedIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, current, () => EMPTY).returned;
}
