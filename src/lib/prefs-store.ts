import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cleanSharedPrefs, mergeShared, type SharedPrefs } from "./prefs-sync";

/**
 * The shared copy of your settings (`lib/prefs-sync.ts`): one JSON value in the same Redis as the
 * Google tokens, or the gitignored `.data/prefs.json` when running locally. Display choices and
 * their change times only; device-only settings (privacy, column split) never come here.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const FILE = join(process.cwd(), ".data", "prefs.json");
const REDIS_KEY = "dashboard:prefs";

export async function readSharedPrefs(): Promise<SharedPrefs> {
  if (kv) return cleanSharedPrefs(await kv.get(REDIS_KEY));
  try {
    return cleanSharedPrefs(await readFile(FILE, "utf8"));
  } catch {
    return cleanSharedPrefs(null);
  }
}

/** Merge a browser's newer settings in (per setting, newer wins) and save. */
export async function pushSharedPrefs(push: SharedPrefs): Promise<SharedPrefs> {
  const next = mergeShared(await readSharedPrefs(), push);
  if (kv) await kv.set(REDIS_KEY, JSON.stringify(next));
  else {
    await mkdir(join(process.cwd(), ".data"), { recursive: true });
    await writeFile(FILE, JSON.stringify(next));
  }
  return next;
}
