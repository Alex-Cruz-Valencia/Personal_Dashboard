"use client";

/**
 * Which day was closed with the night review, on every device (shared state, namespace
 * "dayclosed"; it used to be localStorage `dashboard_day_closed`, moved over once). The task card
 * and the review banner read it; `isDayClosed` says until when it holds.
 */

import { setSlot, useSlot } from "./shared-slot";
import { sharedValues } from "./shared-client";

const LEGACY_KEY = "dashboard_day_closed";

/** Close `iso` (the dashboard's today). */
export const closeDay = (iso: string) => setSlot("dayclosed", iso);

/** Reopen: the task card comes back. Returns the day it was, for an undo. */
export function reopenDay(): string | null {
  const was = sharedValues("dayclosed").current;
  setSlot("dayclosed", null);
  return typeof was === "string" ? was : null;
}

export const useClosedDay = () => useSlot("dayclosed", LEGACY_KEY);
