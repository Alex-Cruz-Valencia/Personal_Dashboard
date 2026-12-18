"use client";

import { parseStamps, PREFS_AT_COOKIE, resolvePrefs, stampChanges, type PrefStamps, type SharedPrefs } from "./prefs-sync";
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

function setCookie(name: string, value: unknown) {
  document.cookie = `${name}=${encodeURIComponent(JSON.stringify(value))};path=/;max-age=${ONE_YEAR};samesite=lax`;
}

const readStamps = (): PrefStamps => parseStamps(readCookie(PREFS_AT_COOKIE));

/** Save the whole object and stamp what changed, so the next render shares it with other devices. */
function save(next: Partial<DashboardSettings>) {
  const before = readStoredSettings(readCookie(PREFS_COOKIE));
  setCookie(PREFS_AT_COOKIE, stampChanges(before, next, readStamps(), Date.now()));
  setCookie(PREFS_COOKIE, next);
}

/**
 * Save a change to the `dashboard_prefs` cookie. It merges into what's already stored, not the
 * resolved settings: those also carry one-off URL overrides (?theme=dark) and the deployment's env
 * defaults, which shouldn't get frozen into the cookie by an unrelated change. The caller refreshes;
 * that render takes the change to every other device (`lib/prefs-sync.ts`), except the device-only
 * ones (privacy, column split).
 */
export function writePrefs(patch: Partial<DashboardSettings>): void {
  save({ ...readStoredSettings(readCookie(PREFS_COOKIE)), ...patch });
}

/** What this browser has saved (no URL overrides, no env defaults). */
export function readPrefs(): Partial<DashboardSettings> {
  return readStoredSettings(readCookie(PREFS_COOKIE));
}

/** Replace the whole saved object: a reset drops fields so the env and defaults apply again (on every device). */
export function replacePrefs(next: Partial<DashboardSettings>): void {
  save(next);
}

/**
 * Bring this browser's cookie in line with what the server resolved (the newer of each setting),
 * without re-stamping anything: a setting changed here since that render keeps its own newer stamp.
 */
export function adoptPrefs(shared: SharedPrefs): void {
  const cookie = readStoredSettings(readCookie(PREFS_COOKIE));
  const stamps = readStamps();
  const { stored, at } = resolvePrefs(cookie, stamps, shared);
  if (JSON.stringify(stored) !== JSON.stringify(cookie)) setCookie(PREFS_COOKIE, stored);
  if (JSON.stringify(at) !== JSON.stringify(stamps)) setCookie(PREFS_AT_COOKIE, at);
}
