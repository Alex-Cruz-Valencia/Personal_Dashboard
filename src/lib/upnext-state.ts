"use client";

/**
 * Calendar readouts hidden with ×, by `upNextKey` (one event on one day), on every device (shared
 * state, namespace "upnext", hashed keys since the key may hold the event's name). The event itself
 * is untouched. Keys are dated, so they only ever match today; entries end after two days.
 */

import { hideKey, showKey, useHiddenKeys, type HiddenKeys } from "./hidden-keys";

const LEGACY_KEY = "dashboard_hidden_upnext";
const KEEP_MS = 2 * 86_400_000;

export const hideUpNext = (key: string) => hideKey("upnext", key, KEEP_MS);
export const showUpNext = (key: string) => showKey("upnext", key);

/** Which readouts are hidden, read after hydration (the server renders none hidden). */
export const useHiddenUpNext = (): HiddenKeys => useHiddenKeys("upnext", LEGACY_KEY);
