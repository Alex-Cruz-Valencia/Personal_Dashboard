/**
 * Settings that follow you between devices. Each browser keeps its settings in the
 * `dashboard_prefs` cookie, as before, plus `dashboard_prefs_at`: when each one was last changed
 * there. The server keeps one shared copy (`prefs-store.ts`) with the same per-setting times. A
 * render takes, setting by setting, whichever is newer; a newer cookie value goes up to the shared
 * copy, and the browser rewrites its cookie with what came down (`PrefsCookieSync`). Pure, so the
 * server, the browser and the tests share it.
 *
 * A few settings stay on the device they were set on (`DEVICE_ONLY`): see there.
 */

import { DEFAULT_SETTINGS, readStoredSettings, type DashboardSettings } from "./settings";

export const PREFS_AT_COOKIE = "dashboard_prefs_at";

/**
 * Settings that belong to one screen, not to you:
 * - privacy: screen-sharing mode is for the screen being shared; turning it on for a call on the
 *   laptop shouldn't blank the iPad, and API routes read it from this browser's cookie.
 * - split: the calendar/tasks column share depends on that screen's width.
 */
export const DEVICE_ONLY = ["privacy", "split"] as const satisfies readonly (keyof DashboardSettings)[];

export type PrefKey = keyof DashboardSettings;
export type SharedPrefKey = Exclude<PrefKey, (typeof DEVICE_ONLY)[number]>;

export const SHARED_PREF_KEYS = (Object.keys(DEFAULT_SETTINGS) as PrefKey[]).filter(
  (k): k is SharedPrefKey => !(DEVICE_ONLY as readonly string[]).includes(k),
);

const isShared = (k: string): k is SharedPrefKey => (SHARED_PREF_KEYS as string[]).includes(k);

/** Setting → when it was last changed (epoch ms, the changing browser's clock; 0 = unknown, older than any change). */
export type PrefStamps = Partial<Record<SharedPrefKey, number>>;

/** The shared copy: values, and when each was set. A stamp without a value means "back to the default". */
export interface SharedPrefs {
  values: Partial<DashboardSettings>;
  at: PrefStamps;
}

export const NO_SHARED_PREFS: SharedPrefs = { values: {}, at: {} };

/** A stamps cookie or stored object back into shape: shared settings only, finite non-negative times. */
export function parseStamps(raw: unknown): PrefStamps {
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const out: PrefStamps = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (isShared(k) && typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.round(v);
  }
  return out;
}

/** Only the shared settings of a stored object. */
function sharedPart(values: Partial<DashboardSettings>): Partial<DashboardSettings> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) if (isShared(k)) out[k] = v;
  return out as Partial<DashboardSettings>;
}

/** The stored shared copy back into shape (values checked as a cookie's are). */
export function cleanSharedPrefs(raw: unknown): SharedPrefs {
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return NO_SHARED_PREFS;
    }
  }
  if (!obj || typeof obj !== "object") return NO_SHARED_PREFS;
  const { values, at } = obj as { values?: unknown; at?: unknown };
  return { values: sharedPart(readStoredSettings(JSON.stringify(values ?? {}))), at: parseStamps(at) };
}

export interface Resolved {
  /** What this request goes by: the newer of each shared setting, plus this device's own. */
  stored: Partial<DashboardSettings>;
  /** The stamps that go with `stored`, for the browser's cookie. */
  at: PrefStamps;
  /** Settings this browser changed more recently than the shared copy knows; null when none. */
  push: SharedPrefs | null;
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Setting by setting, the newer of this browser's cookie and the shared copy. A cookie from before
 * settings were shared has no stamps: its values count as oldest (0), so they fill gaps in the
 * shared copy but never override it. `server` null means there's no shared copy to go by (none
 * configured, or it couldn't be read): the cookie stands alone and nothing is pushed.
 */
export function resolvePrefs(cookie: Partial<DashboardSettings>, cookieAt: PrefStamps, server: SharedPrefs | null): Resolved {
  if (!server) return { stored: cookie, at: cookieAt, push: null };
  const stored: Record<string, unknown> = {};
  const at: PrefStamps = {};
  const push: SharedPrefs = { values: {}, at: {} };
  let pushed = false;
  // This device's own settings come from its cookie alone.
  for (const k of DEVICE_ONLY) if (has(cookie, k)) stored[k] = cookie[k];
  for (const k of SHARED_PREF_KEYS) {
    const c = has(cookieAt, k) ? cookieAt[k] : has(cookie, k) ? 0 : undefined;
    const s = has(server.at, k) ? server.at[k] : has(server.values, k) ? 0 : undefined;
    if (c === undefined && s === undefined) continue;
    if (s === undefined || (c !== undefined && c > s)) {
      if (has(cookie, k)) {
        stored[k] = cookie[k];
        (push.values as Record<string, unknown>)[k] = cookie[k];
      }
      at[k] = c as number;
      push.at[k] = c as number;
      pushed = true;
    } else {
      if (has(server.values, k)) stored[k] = server.values[k];
      at[k] = s;
    }
  }
  return { stored: stored as Partial<DashboardSettings>, at, push: pushed ? push : null };
}

/** A push applied to the shared copy, setting by setting, the newer stamp winning (ties keep the copy). */
export function mergeShared(store: SharedPrefs, push: SharedPrefs): SharedPrefs {
  const values: Record<string, unknown> = { ...store.values };
  const at: PrefStamps = { ...store.at };
  for (const k of SHARED_PREF_KEYS) {
    if (!has(push.at, k)) continue;
    const incoming = push.at[k] as number;
    const current = has(store.at, k) ? (store.at[k] as number) : has(store.values, k) ? 0 : undefined;
    if (current !== undefined && incoming <= current) continue;
    at[k] = incoming;
    if (has(push.values, k)) values[k] = (push.values as Record<string, unknown>)[k];
    else delete values[k];
  }
  return cleanSharedPrefs({ values, at });
}

/**
 * Stamps after a change in this browser: every shared setting whose saved value differs between
 * `before` and `after` (set, changed or dropped) gets `now`, or one past the stamp this browser
 * already holds for it if that's later. The stamps here include the ones adopted from the shared
 * copy (`adoptPrefs`), so a change made after seeing another device's value always outranks it,
 * even when this device's clock runs behind that one's; otherwise the next render would hand the
 * older shared value back and the change would seem to do nothing.
 */
export function stampChanges(before: Partial<DashboardSettings>, after: Partial<DashboardSettings>, at: PrefStamps, now: number): PrefStamps {
  const next: PrefStamps = { ...at };
  for (const k of SHARED_PREF_KEYS) {
    const a = has(before, k) ? JSON.stringify(before[k]) : undefined;
    const b = has(after, k) ? JSON.stringify(after[k]) : undefined;
    if (a !== b) next[k] = Math.max(now, (at[k] ?? 0) + 1);
  }
  return next;
}
