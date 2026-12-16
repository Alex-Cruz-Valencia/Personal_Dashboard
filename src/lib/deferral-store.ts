import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyMove, MAX_TRACKED, moveStep, parseDeferrals, pruneDeferrals, type Deferrals } from "./deferrals";

/**
 * How often each task was pushed to a later day, shared by every device: one hash in the same
 * Redis as the Google tokens, or the gitignored `.data/deferrals.json` when running locally.
 * Task ids and counts only; nothing is written to Todoist.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const FILE = join(process.cwd(), ".data", "deferrals.json");
const KEY = "dashboard:deferrals";
const KEEP_SECONDS = 60 * 86_400;

async function readFileStore(): Promise<Deferrals> {
  try {
    return parseDeferrals(JSON.parse(await readFile(FILE, "utf8")));
  } catch {
    return {};
  }
}

/** Every remembered count, recent ones only. */
export async function readDeferrals(todayIso: string): Promise<Deferrals> {
  const raw = kv ? await kv.hgetall<Record<string, unknown>>(KEY) : await readFileStore();
  return pruneDeferrals(parseDeferrals(raw ?? {}), todayIso);
}

/** Count one move of task `id` from `from` to `to` (a later day adds one, an earlier one takes one away). */
export async function noteMove(id: string, from: string | null | undefined, to: string | null | undefined, todayIso: string): Promise<void> {
  if (!moveStep(from, to)) return;
  if (kv) {
    const prev = parseDeferrals({ [id]: await kv.hget(KEY, id) });
    const next = applyMove(prev, id, from, to, todayIso);
    if (next[id]) await kv.hset(KEY, { [id]: JSON.stringify(next[id]) });
    else await kv.hdel(KEY, id);
    await kv.expire(KEY, KEEP_SECONDS);
    // Old and finished tasks are never moved again: now and then, keep only what's current.
    if ((await kv.hlen(KEY)) > MAX_TRACKED) {
      const kept = await readDeferrals(todayIso);
      await kv.del(KEY);
      if (Object.keys(kept).length) {
        await kv.hset(KEY, Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, JSON.stringify(v)])));
        await kv.expire(KEY, KEEP_SECONDS);
      }
    }
    return;
  }
  const next = applyMove(await readFileStore(), id, from, to, todayIso);
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(next));
}
