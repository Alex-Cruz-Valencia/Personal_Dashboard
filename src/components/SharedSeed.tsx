"use client";

import { useEffect } from "react";
import { seedShared } from "@/lib/shared-client";
import type { SharedSnapshot } from "@/lib/shared-state";

/**
 * Hands each render's cross-device snapshot to the browser's shared state, so what another device
 * hid (a Slack row marked read, a banner, a review's "Later") is hidden here after the next refresh.
 */
export function SharedSeed({ snapshot }: { snapshot: SharedSnapshot | undefined }) {
  useEffect(() => seedShared(snapshot), [snapshot]);
  return null;
}
