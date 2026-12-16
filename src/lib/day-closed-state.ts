"use client";

/**
 * Which day this browser closed with the night review (localStorage `dashboard_day_closed`).
 * The task card and the review banner read it; `isDayClosed` says until when it holds.
 */

import { useSyncExternalStore } from "react";

const KEY = "dashboard_day_closed";

let closed: string | null | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function read(): string | null {
  if (closed === undefined) {
    try {
      closed = window.localStorage.getItem(KEY);
    } catch {
      closed = null;
    }
  }
  return closed;
}

function store(next: string | null) {
  closed = next;
  try {
    if (next) window.localStorage.setItem(KEY, next);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode: it still holds for this page view */
  }
  changed();
}

/** Close `iso` (the dashboard's today). */
export const closeDay = (iso: string) => store(iso);

/** Reopen: the task card comes back. Returns the day it was, for an undo. */
export function reopenDay(): string | null {
  const was = read();
  store(null);
  return was;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    closed = e.newValue;
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export const useClosedDay = () => useSyncExternalStore(subscribe, read, () => null);
