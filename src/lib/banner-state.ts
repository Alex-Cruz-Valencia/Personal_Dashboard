"use client";

/**
 * All-day banners hidden from the day calendar, on every device (shared state, namespace
 * "banners", hashed keys since an event without an id is keyed by its name). Nothing is written to
 * Google, and the event stays in Google Calendar and the week view. A repeating event's next
 * occurrence has its own id, so it comes back. Kept for 90 days, which outlasts any banner worth hiding.
 */

import { hideKey, showKey, useHiddenKeys, type HiddenKeys } from "./hidden-keys";

const LEGACY_KEY = "dashboard_hidden_banners";
const KEEP_MS = 90 * 86_400_000;

export const hideBanner = (id: string) => hideKey("banners", id, KEEP_MS);
export const showBanner = (id: string) => showKey("banners", id);

/** Which banners are hidden. None during server render and hydration. */
export const useHiddenBanners = (): HiddenKeys => useHiddenKeys("banners", LEGACY_KEY);
