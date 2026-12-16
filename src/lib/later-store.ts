import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cleanLater, type LaterMap } from "./later";

/**
 * Message snoozes ("Later"), shared by every device: one Redis hash of hide id → return time, in
 * the same Redis as the Google tokens, or the gitignored `.data/` folder when running locally.
 * Keys and times only, never who sent what. Nothing is written to Gmail or Slack.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const FILE = join(process.cwd(), ".data", "later.json");
const REDIS_KEY = "dashboard:later";
/** The whole hash expires a while after its last write, so an abandoned one doesn't linger. */
const KEEP_SECONDS = 14 * 86_400;

async function readFileStore(): Promise<unknown> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as unknown;
  } catch {
    return {};
  }
}

async function writeFileStore(map: LaterMap) {
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(map));
}

/** Every snooze still hidden or recently back, cleaned. */
export async function readLater(now = Date.now()): Promise<LaterMap> {
  if (kv) return cleanLater(await kv.hgetall(REDIS_KEY), now);
  return cleanLater(await readFileStore(), now);
}

/** Set (a time) or clear (null) one row's snooze; returns the map as it now stands. */
export async function writeLater(key: string, until: number | null, now = Date.now()): Promise<LaterMap> {
  if (kv) {
    if (until === null) await kv.hdel(REDIS_KEY, key);
    else await kv.hset(REDIS_KEY, { [key]: until });
    await kv.expire(REDIS_KEY, KEEP_SECONDS);
    const all = (await kv.hgetall(REDIS_KEY)) ?? {};
    const kept = cleanLater(all, now);
    // Old entries (past their return tag) are dropped as they're found.
    const stale = Object.keys(all).filter((k) => !(k in kept));
    if (stale.length) await kv.hdel(REDIS_KEY, ...stale);
    return kept;
  }
  const map = cleanLater(await readFileStore(), now);
  if (until === null) delete map[key];
  else map[key] = until;
  const kept = cleanLater(map, now);
  await writeFileStore(kept);
  return kept;
}
