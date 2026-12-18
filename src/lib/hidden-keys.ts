"use client";

/**
 * "Hidden until" sets kept in shared state (`lib/shared-client.ts`) under hashed keys, for things
 * whose key may carry an event's name (a banner or readout of an event without an id): only the
 * hash leaves the browser. Used by `banner-state.ts` and `upnext-state.ts`.
 */

import { useEffect, useMemo } from "react";
import { hashKey, type SharedNs } from "./shared-state";
import { importLegacy, putShared, useSharedValues } from "./shared-client";

export interface HiddenKeys {
  has(key: string): boolean;
}

export function hideKey(ns: SharedNs, key: string, keepMs: number) {
  putShared(ns, hashKey(key), Date.now() + keepMs);
}

export function showKey(ns: SharedNs, key: string) {
  putShared(ns, hashKey(key), null);
}

/** Once: what an older page kept in `legacyKey` (raw key → until) moves to shared state, hashed. */
export function moveLegacyKeys(ns: SharedNs, legacyKey: string) {
  if (typeof window === "undefined") return;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(legacyKey);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    importLegacy(
      ns,
      Object.fromEntries(
        Object.entries(parsed)
          .filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > now)
          .map(([k, t]) => [hashKey(k), t]),
      ),
    );
  } catch {
    /* unreadable: nothing to move */
  }
  try {
    window.localStorage.removeItem(legacyKey);
  } catch {
    /* private mode */
  }
}

/** Whether a key is hidden now. Nothing is hidden during server render and hydration. */
export function useHiddenKeys(ns: SharedNs, legacyKey: string): HiddenKeys {
  const values = useSharedValues(ns);
  useEffect(() => moveLegacyKeys(ns, legacyKey), [ns, legacyKey]);
  // Expired entries also leave with the next snapshot; checking the clock here keeps them honest in between.
  return useMemo(() => ({ has: (key: string) => Number(values[hashKey(key)] ?? 0) > Date.now() }), [values]);
}
