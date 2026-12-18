"use client";

/**
 * One shared string per namespace (`lib/shared-client.ts`): the review prompts' put-off slot, the
 * closed day. Set on one device, it holds on all of them by the next refresh.
 */

import { useEffect } from "react";
import type { SharedNs } from "./shared-state";
import { importLegacy, putShared, useSharedValues } from "./shared-client";

const ID = "current";

export const setSlot = (ns: SharedNs, value: string | null) => putShared(ns, ID, value);

/** Once: the value an older page kept under `legacyKey` moves to shared state. */
function moveLegacy(ns: SharedNs, legacyKey: string) {
  try {
    const old = window.localStorage.getItem(legacyKey);
    if (old) importLegacy(ns, { [ID]: old });
    window.localStorage.removeItem(legacyKey);
  } catch {
    /* private mode: nothing to move */
  }
}

/** The namespace's value, or null. Null during server render and hydration. */
export function useSlot(ns: SharedNs, legacyKey: string): string | null {
  const values = useSharedValues(ns);
  useEffect(() => moveLegacy(ns, legacyKey), [ns, legacyKey]);
  const v = values[ID];
  return typeof v === "string" ? v : null;
}
