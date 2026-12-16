import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cleanHighlight, nextDay, type Highlight, type Highlights } from "./highlight";

/**
 * The day's Highlight, shared by every device: one key per date in the same Redis as the Google
 * tokens (gone after three days), or the gitignored `.data/` folder when running locally.
 * Holds a task id and its name only; nothing is written to Todoist.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const FILE = join(process.cwd(), ".data", "highlights.json");
const KEEP_SECONDS = 3 * 86_400;
/** The file keeps this many dates, newest first. */
const KEEP_DATES = 4;
const redisKey = (day: string) => `dashboard:highlight:${day}`;

async function readFileStore(): Promise<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(await readFile(FILE, "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function readOne(day: string): Promise<Highlight | null> {
  if (kv) return cleanHighlight(await kv.get(redisKey(day)));
  return cleanHighlight((await readFileStore())[day]);
}

/** Today's pick and tomorrow's (made at night). */
export async function readHighlights(today: string): Promise<Highlights> {
  const [t, n] = await Promise.all([readOne(today), readOne(nextDay(today))]);
  return { today: t, tomorrow: n };
}

/** Set or clear (null) the pick for `day`. */
export async function writeHighlight(day: string, highlight: Highlight | null): Promise<void> {
  if (kv) {
    if (highlight) await kv.set(redisKey(day), highlight, { ex: KEEP_SECONDS });
    else await kv.del(redisKey(day));
    return;
  }
  const store = await readFileStore();
  if (highlight) store[day] = highlight;
  else delete store[day];
  const kept = Object.fromEntries(
    Object.entries(store)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, KEEP_DATES),
  );
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(kept));
}
