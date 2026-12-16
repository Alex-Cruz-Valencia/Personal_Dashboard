"use client";

/**
 * Whether the weekly review is open (the prompt, ⌘K and `?review=week` open it; the task card shows
 * it), plus which week's prompt was put off or finished, in this browser only (localStorage
 * `dashboard_weekly_review`). The next week's slot brings the prompt back by itself.
 */

import { useSyncExternalStore } from "react";

const KEY = "dashboard_weekly_review";
export { WEEKLY_EVENT } from "./weekly-review";

let open = false;
let hidden: string | null | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function setWeeklyOpen(next: boolean) {
  open = next;
  changed();
}

function readHidden(): string | null {
  if (hidden === undefined) {
    try {
      hidden = window.localStorage.getItem(KEY);
    } catch {
      hidden = null;
    }
  }
  return hidden;
}

/** Hide this week's prompt: "Later", or the pass reached its end. */
export function hideWeeklyPrompt(slot: string) {
  hidden = slot;
  try {
    window.localStorage.setItem(KEY, slot);
  } catch {
    /* private mode: it still works for this page view */
  }
  changed();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const useWeeklyOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

export const useWeeklyHidden = () => useSyncExternalStore(subscribe, readHidden, () => null);
