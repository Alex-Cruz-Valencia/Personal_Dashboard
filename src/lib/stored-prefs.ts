import "server-only";
import { after } from "next/server";
import { features } from "./config";
import { parseStamps, PREFS_AT_COOKIE, resolvePrefs, type PrefStamps } from "./prefs-sync";
import { pushSharedPrefs, readSharedPrefs } from "./prefs-store";
import { PREFS_COOKIE, readStoredSettings, type DashboardSettings } from "./settings";

interface CookieJar {
  get(name: string): { value: string } | undefined;
}

export interface StoredPrefs {
  /** The saved settings this request goes by (before URL overrides, env and defaults). */
  stored: Partial<DashboardSettings>;
  /** Their change times, for `PrefsCookieSync` to write back into this browser's cookie. */
  at: PrefStamps;
  /** Whether a shared copy took part (a private deployment whose store answered). */
  synced: boolean;
}

/**
 * This browser's saved settings merged with the shared copy, newer setting wins (`prefs-sync.ts`).
 * Anything this browser changed more recently goes up to the shared copy after the response. Only a
 * private deployment shares; elsewhere, or if the store can't be read, the cookie stands alone.
 */
export async function storedPrefs(jar: CookieJar): Promise<StoredPrefs> {
  const cookie = readStoredSettings(jar.get(PREFS_COOKIE)?.value);
  const cookieAt = parseStamps(safeDecode(jar.get(PREFS_AT_COOKIE)?.value));
  const sharing = features.google || features.composio || features.todoist;
  const server = sharing
    ? await readSharedPrefs().catch((err: unknown) => {
        console.error(`[prefs] shared settings unreadable: ${(err as Error).name}`);
        return null;
      })
    : null;
  const { stored, at, push } = resolvePrefs(cookie, cookieAt, server);
  if (push) {
    after(() =>
      pushSharedPrefs(push).catch((err: unknown) => {
        console.error(`[prefs] shared settings not saved: ${(err as Error).name}`);
      }),
    );
  }
  return { stored, at, synced: server !== null };
}

function safeDecode(v: string | undefined): string | undefined {
  if (!v) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
