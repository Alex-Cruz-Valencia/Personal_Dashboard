"use client";

/**
 * Whether the day review is open, shared by the task card that shows it and the banner and chip
 * that open it, plus "Later" on the banner: hidden until the next review, on every device (shared
 * state, namespace "review").
 */

import { useSyncExternalStore } from "react";
import { setSlot, useSlot } from "./shared-slot";

const LEGACY_KEY = "dashboard_review_later";

let open = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function setReviewOpen(next: boolean) {
  open = next;
  changed();
}

/** `slot` names this review (the day and mode), so the next one shows again by itself. */
export const hideReviewPrompt = (slot: string) => setSlot("review", slot);

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const useReviewOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

export const useReviewLater = () => useSlot("review", LEGACY_KEY);
