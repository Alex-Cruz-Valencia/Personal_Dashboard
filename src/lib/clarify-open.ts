"use client";

/**
 * Whether Clarify is open. The task card's footer opens it, and the dashboard swaps the calendar
 * and task cards for one wide Clarify card while it's open, so the state lives outside both.
 */

import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

export function setClarifyOpen(next: boolean) {
  open = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useClarifyOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open, () => false);
}
