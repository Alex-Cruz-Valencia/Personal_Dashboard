/**
 * Reads the calendar links in `ICAL_URLS`: each a secret iCal address, fetched with a timeout and
 * a size cap, parsed by `parse.ts` into read-only events. The addresses are secrets, so nothing
 * here logs one or puts one in an error: failures say "The calendar link …" and a status, and
 * `dashboard-data.ts` labels them by position ("Calendar link 2").
 */

import "server-only";
import { config } from "../config";
import type { GCalEvent } from "../google/calendar";
import { dayBoundsUtc } from "../time";
import { fetchableUrl, icalUrls, looksLikeIcs, readCapped } from "./link";
import { eventsFromIcs } from "./parse";

const TIMEOUT_MS = 10_000;
/** Feeds change slowly, and Google regenerates its own only every few hours. */
const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; text: string }>();

export function icalLinks(): string[] {
  return icalUrls(config.ical.urls);
}

/** Any error from the fetch, minus anything that could carry the address. */
function scrubbed(err: unknown): Error {
  const e = err as { name?: string; message?: string } | null;
  if (e?.name === "TimeoutError" || e?.name === "AbortError") {
    const out = new Error("The calendar link timed out");
    out.name = "TimeoutError";
    return out;
  }
  if (typeof e?.message === "string" && e.message.startsWith("The calendar link")) return err as Error;
  return new Error("The calendar link fetch failed");
}

async function fetchIcs(raw: string, fresh = false): Promise<string> {
  const hit = cache.get(raw);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.text;
  const url = fetchableUrl(raw);
  let text: string;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      headers: { accept: "text/calendar, text/plain;q=0.8, */*;q=0.5" },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`The calendar link answered ${res.status}`);
    }
    text = await readCapped(res.body);
  } catch (err) {
    throw scrubbed(err);
  }
  if (!looksLikeIcs(text)) throw new Error("The calendar link didn't return a calendar; use the secret address in iCal format");
  cache.set(raw, { at: Date.now(), text });
  return text;
}

/**
 * One link's events that touch `fromIso` … `toIso` (local days in `timezone`, inclusive). `fresh`
 * skips the 5-minute copy (Settings → Connections' Test).
 */
export async function readIcalLink(raw: string, fromIso: string, toIso: string, timezone: string, fresh = false): Promise<GCalEvent[]> {
  const text = await fetchIcs(raw, fresh);
  const from = Date.parse(dayBoundsUtc(fromIso, timezone).timeMin);
  const to = Date.parse(dayBoundsUtc(toIso, timezone).timeMax);
  return eventsFromIcs(text, { fromIso, toIso, fromMs: from, toMs: to }, timezone);
}
