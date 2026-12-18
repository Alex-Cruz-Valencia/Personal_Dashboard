"use client";

/**
 * The browser's side of cross-device state (`lib/shared-state.ts`). Every page render carries the
 * server's snapshot (`DashboardData.shared`, fed in by `SharedSeed`), and the page re-renders every
 * minute, so a row marked read on the laptop is gone on the iPad by the next refresh. A click here
 * changes this browser at once and posts to `/api/shared`; a write the server hasn't taken yet stays
 * on top of every snapshot (and is re-sent) until it has. Where there's no store (the demo), writes
 * stay in this browser.
 */

import { useSyncExternalStore } from "react";
import {
  cleanShared,
  entryKey,
  overlay,
  tidyLocal,
  validSharedId,
  validValue,
  valuesOf,
  type LocalWrites,
  type SharedEntries,
  type SharedNs,
  type SharedSnapshot,
  type SharedValue,
} from "./shared-state";

const LOCAL_KEY = "dashboard_shared_local";
/** A visible page asks the server at most this often on its own (a refresh's snapshot also counts). */
const PULL_MS = 30_000;

let server: SharedEntries = {};
let serverAt = 0;
let local: LocalWrites | null = null;
let values: Record<string, SharedValue> = {};
let ready = false;
const listeners = new Set<() => void>();
const byNs = new Map<SharedNs, Record<string, string | number>>();
const EMPTY: Record<string, string | number> = {};

function readLocal(): LocalWrites {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LOCAL_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as LocalWrites) : {};
  } catch {
    return {};
  }
}

function saveLocal() {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(local ?? {}));
  } catch {
    /* private mode: it still holds for this page view */
  }
}

function ensure(): LocalWrites {
  if (!local) {
    local = tidyLocal(readLocal(), server, Date.now());
    values = overlay(server, local);
    ready = true;
  }
  return local;
}

function changed() {
  values = overlay(server, ensure());
  byNs.clear();
  listeners.forEach((l) => l());
}

let flushing = false;
let again = false;

/** Send every write the server hasn't taken yet, in one batch. */
async function flush(): Promise<void> {
  if (typeof window === "undefined") return;
  if (flushing) {
    again = true;
    return;
  }
  const mine = ensure();
  const pending = Object.entries(mine).filter(([, w]) => w.sent === undefined && !w.localOnly).slice(0, 50);
  if (!pending.length) return;
  flushing = true;
  try {
    const writes = pending.map(([k, w]) => {
      const bar = k.indexOf("|");
      return { ns: k.slice(0, bar), id: k.slice(bar + 1), v: w.v };
    });
    const res = await fetch("/api/shared", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ writes }),
    });
    if (res.ok) {
      const snap = (await res.json()) as SharedSnapshot;
      const now = Date.now();
      server = cleanShared(snap.entries, now);
      serverAt = snap.at;
      for (const [k, w] of pending) {
        // A newer click on the same row since this batch left waits for the next one.
        if (mine[k] === w) mine[k] = { ...w, sent: server[k]?.t ?? snap.at };
      }
    } else if (res.status === 400) {
      // No store here (demo), or refused: keep them in this browser only.
      for (const [k, w] of pending) if (mine[k] === w) mine[k] = { ...w, localOnly: true };
    }
    // Anything else (offline, 5xx): left pending, re-sent with the next snapshot.
  } catch {
    /* offline: re-sent later */
  } finally {
    flushing = false;
  }
  local = tidyLocal(mine, server, Date.now());
  saveLocal();
  changed();
  if (again) {
    again = false;
    void flush();
  }
}

/** Set (a time or slot) or take back (null) one entry, here at once and on every device soon. */
export function putShared(ns: SharedNs, id: string, v: SharedValue): void {
  const mine = ensure();
  const ok = validSharedId(id) && validValue(ns, v, Date.now()) !== undefined;
  mine[entryKey(ns, id)] = { v, at: Date.now(), ...(ok ? {} : { localOnly: true }) };
  saveLocal();
  changed();
  void flush();
}

/**
 * Bring entries kept by an older version of the page (its own localStorage key) into the shared
 * state, once, without overriding anything already set. Returns nothing; the caller drops its key.
 */
export function importLegacy(ns: SharedNs, entries: Record<string, SharedValue>): void {
  const mine = ensure();
  let any = false;
  const now = Date.now();
  for (const [id, v] of Object.entries(entries)) {
    const k = entryKey(ns, id);
    if (k in values || k in mine || v === null) continue;
    const ok = validSharedId(id) && validValue(ns, v, now) !== undefined;
    mine[k] = { v, at: now, ...(ok ? {} : { localOnly: true }) };
    any = true;
  }
  if (!any) return;
  saveLocal();
  changed();
  void flush();
}

/** Take a server snapshot (from a page render or a pull); older ones are ignored. */
export function seedShared(snap: SharedSnapshot | null | undefined): void {
  if (!snap || !snap.at || snap.at < serverAt) return;
  const now = Date.now();
  server = cleanShared(snap.entries, now);
  serverAt = snap.at;
  local = tidyLocal(ensure(), server, now);
  saveLocal();
  changed();
  void flush();
}

let lastPull = 0;
async function pull() {
  if (document.visibilityState !== "visible" || Date.now() - lastPull < PULL_MS) return;
  lastPull = Date.now();
  try {
    const res = await fetch("/api/shared", { cache: "no-store" });
    if (res.ok) seedShared((await res.json()) as SharedSnapshot);
  } catch {
    /* offline: keep what's here */
  }
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== LOCAL_KEY) return;
  local = tidyLocal(readLocal(), server, Date.now());
  changed();
};
const onVisible = () => void pull();

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    void pull();
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

/** One namespace's live values, id → value. Not a hook: for stores that keep their own snapshot. */
export function sharedValues(ns: SharedNs): Record<string, string | number> {
  if (typeof window === "undefined") return EMPTY;
  if (!ready) ensure();
  let hit = byNs.get(ns);
  if (!hit) {
    hit = valuesOf(values, ns);
    byNs.set(ns, hit);
  }
  return hit;
}

/** Listen for any change (a click, another tab, a snapshot). */
export const subscribeShared = subscribe;

/** One namespace's values for a component. Empty during server render and hydration. */
export function useSharedValues(ns: SharedNs): Record<string, string | number> {
  return useSyncExternalStore(subscribe, () => sharedValues(ns), () => EMPTY);
}
