"use client";

/**
 * Whether the weekly review is open (the prompt, ⌘K and `?review=week` open it; the task card shows
 * it), plus which week's prompt was put off or finished, on every device (shared state, namespace
 * "weekly"). The next week's slot brings the prompt back by itself.
 */

import { useSyncExternalStore } from "react";
import { setSlot, useSlot } from "./shared-slot";

const LEGACY_KEY = "dashboard_weekly_review";
export { WEEKLY_EVENT } from "./weekly-review";

let open = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function setWeeklyOpen(next: boolean) {
  open = next;
  changed();
}

/** Hide this week's prompt: "Later", or the pass reached its end. */
export const hideWeeklyPrompt = (slot: string) => setSlot("weekly", slot);

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const useWeeklyOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

export const useWeeklyHidden = () => useSlot("weekly", LEGACY_KEY);
