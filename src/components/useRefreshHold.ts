"use client";

import { useEffect } from "react";
import { holdRefresh } from "@/lib/refresh-hold";

/** Holds the page's auto-refresh while `active` (default: while mounted). See `lib/refresh-hold.ts`. */
export function useRefreshHold(reason: string, active = true): void {
  useEffect(() => (active ? holdRefresh(reason) : undefined), [reason, active]);
}
