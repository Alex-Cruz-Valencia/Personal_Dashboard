import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyWrites, cleanShared, entryKey, type SharedEntries, type SharedSnapshot, type SharedWrite } from "./shared-state";

/**
 * Cross-device state (`lib/shared-state.ts`): one Redis hash of `ns|id` → `{ v, t }`, in the same
 * Redis as the Google tokens, or the gitignored `.data/shared-state.json` when running locally.
 * Ids, return times and slot strings only, never who sent what. Nothing is written to Gmail, Slack
 * or Google Calendar from here.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const FILE = join(process.cwd(), ".data", "shared-state.json");
const REDIS_KEY = "dashboard:shared";
/** The whole hash expires a while after its last write, past every namespace's own lifetime. */
const KEEP_SECONDS = 100 * 86_400;

async function readFileStore(): Promise<unknown> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as unknown;
  } catch {
    return {};
  }
}

async function readRaw(): Promise<unknown> {
  return kv ? ((await kv.hgetall(REDIS_KEY)) ?? {}) : readFileStore();
}

/** Every live entry, cleaned. */
export async function readShared(now = Date.now()): Promise<SharedSnapshot> {
  return { entries: cleanShared(await readRaw(), now), at: now };
}

/** Apply a batch of writes (stamped with the server's clock); returns the map as it now stands. */
export async function writeShared(writes: SharedWrite[], now = Date.now()): Promise<SharedSnapshot> {
  const raw = await readRaw();
  const before = cleanShared(raw, now);
  const after: SharedEntries = applyWrites(before, writes, now);
  if (kv) {
    const set: Record<string, string> = {};
    for (const w of writes) {
      const k = entryKey(w.ns, w.id);
      if (after[k]) set[k] = JSON.stringify(after[k]);
    }
    if (Object.keys(set).length) await kv.hset(REDIS_KEY, set);
    // Expired, malformed or over-the-cap fields go as they're found.
    const stale = Object.keys((raw as Record<string, unknown>) ?? {}).filter((k) => !(k in after));
    if (stale.length) await kv.hdel(REDIS_KEY, ...stale);
    await kv.expire(REDIS_KEY, KEEP_SECONDS);
  } else {
    await mkdir(join(process.cwd(), ".data"), { recursive: true });
    await writeFile(FILE, JSON.stringify(after));
  }
  return { entries: after, at: now };
}
