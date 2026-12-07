"use client";

import { PREFS_COOKIE, readStoredSettings, type DashboardSettings } from "./settings";

const ONE_YEAR = 60 * 60 * 24 * 365;

function readCookie(name: string): string | undefined {
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  if (!hit) return undefined;
  try {
    return decodeURIComponent(hit.slice(name.length + 1));
  } catch {
    return undefined;
  }
}

/**
 * Save a change to the `dashboard_prefs` cookie. It merges into what's already stored, not the
 * resolved settings: those also carry one-off URL overrides (?theme=dark) and the deployment's env
 * defaults, which shouldn't get frozen into the cookie by an unrelated change. The caller refreshes.
 */
export function writePrefs(patch: Partial<DashboardSettings>): void {
  const next = { ...readStoredSettings(readCookie(PREFS_COOKIE)), ...patch };
  document.cookie = `${PREFS_COOKIE}=${encodeURIComponent(JSON.stringify(next))};path=/;max-age=${ONE_YEAR};samesite=lax`;
}
