"use client";

/**
 * Calendar readouts hidden with ×, by `upNextKey` (one event on one day). This browser only; the
 * event itself is untouched. Keys are dated, so they only ever match today; stored ones are
 * dropped after two days.
 */

import { useSyncExternalStore } from "react";

const KEY = "dashboard_hidden_upnext";
const KEEP_MS = 2 * 86_400_000;

const EMPTY: ReadonlySet<string> = new Set();
let until: Record<string, number> | null = null;
let snapshot: ReadonlySet<string> = EMPTY;
const listeners = new Set<() => void>();

function current(): ReadonlySet<string> {
  if (!until) {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
      const now = Date.now();
      until = Object.fromEntries(Object.entries(parsed).filter(([, t]) => t > now));
    } catch {
      until = {};
    }
    snapshot = new Set(Object.keys(until));
  }
  return snapshot;
}

function save(next: Record<string, number>) {
  until = next;
  snapshot = new Set(Object.keys(next));
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: it still holds for this page view */
  }
  listeners.forEach((l) => l());
}

export function hideUpNext(key: string) {
  current();
  save({ ...until, [key]: Date.now() + KEEP_MS });
}

export function showUpNext(key: string) {
  current();
  save(Object.fromEntries(Object.entries(until ?? {}).filter(([k]) => k !== key)));
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** The hidden readout keys, read after hydration (the server renders none hidden). */
export function useHiddenUpNext(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, current, () => EMPTY);
}
