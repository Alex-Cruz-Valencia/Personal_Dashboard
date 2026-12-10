import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { addCorrectionTo, cleanCorrection, cleanTaskProfile, taskStyleBlock, type TaskCorrection, type TaskProfile } from "./task-style";

/**
 * Where "how I make tasks" lives: the profile (`npm run task:profile`) and the corrections Clarify
 * collects. Same private stores as the email profile: Redis when configured, else the gitignored
 * `.data/` folder. Never in the repo; the public demo has neither store.
 */

export const TASK_PROFILE_KEY = "dashboard:task-profile";
export const TASK_CORRECTIONS_KEY = "dashboard:task-corrections";
const PROFILE_FILE = join(process.cwd(), ".data", "task-profile.json");
const CORRECTIONS_FILE = join(process.cwd(), ".data", "task-corrections.json");

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

async function load(key: string, file: string): Promise<unknown> {
  if (kv) return kv.get(key);
  return JSON.parse(await readFile(file, "utf8"));
}

export async function readTaskProfile(): Promise<TaskProfile | null> {
  try {
    return cleanTaskProfile(await load(TASK_PROFILE_KEY, PROFILE_FILE));
  } catch {
    return null;
  }
}

export async function readCorrections(): Promise<TaskCorrection[]> {
  try {
    const raw = await load(TASK_CORRECTIONS_KEY, CORRECTIONS_FILE);
    const now = Date.now();
    return (Array.isArray(raw) ? raw : []).flatMap((c) => cleanCorrection(c, now) ?? []);
  } catch {
    return [];
  }
}

/** Keeps one correction (already checked). Read-modify-write: a lost race only drops one example. */
export async function saveCorrection(c: TaskCorrection): Promise<void> {
  const next = addCorrectionTo(await readCorrections(), c);
  if (kv) {
    await kv.set(TASK_CORRECTIONS_KEY, next);
    return;
  }
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(CORRECTIONS_FILE, JSON.stringify(next, null, 2));
}

/** The block for a prompt, or "" when nothing is learned yet. Never throws. */
export async function readTaskStyle(opts?: { priority?: boolean }): Promise<string> {
  const [profile, corrections] = await Promise.all([readTaskProfile(), readCorrections()]);
  return taskStyleBlock(profile, corrections, opts);
}
