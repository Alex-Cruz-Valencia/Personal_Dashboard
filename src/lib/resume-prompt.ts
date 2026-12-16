"use client";

/**
 * Which task is asking "where did you leave it?" right now. Stopping a Focus session or the task
 * menu's "Where I left off…" sets it; the task card shows the one-line form. Nothing is written
 * until Save is clicked there.
 */

import { useSyncExternalStore } from "react";

export interface ResumeAsk {
  id: string;
  name: string;
}

let ask: ResumeAsk | null = null;
const listeners = new Set<() => void>();

export function askResume(next: ResumeAsk | null) {
  ask = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useResumeAsk(): ResumeAsk | null {
  return useSyncExternalStore(subscribe, () => ask, () => null);
}
