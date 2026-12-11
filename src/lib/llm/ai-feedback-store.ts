import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  addAiCorrection,
  bumpScore,
  cleanAiCorrection,
  cleanScore,
  correctionsBlock,
  removeAiCorrection,
  type AiCorrection,
  type AiScore,
  type FeedbackSource,
} from "./ai-feedback";

/**
 * Where the learning loop keeps what it learns: corrections and the kept/changed tally. Same
 * private stores as the task and email profiles (Redis when configured, else the gitignored
 * `.data/` folder), never the repo. Only short item names and choices, never message text.
 */

export const AI_CORRECTIONS_KEY = "dashboard:ai-corrections";
export const AI_SCORE_KEY = "dashboard:ai-score";
const CORRECTIONS_FILE = join(process.cwd(), ".data", "ai-corrections.json");
const SCORE_FILE = join(process.cwd(), ".data", "ai-score.json");

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

async function load(key: string, file: string): Promise<unknown> {
  if (kv) return kv.get(key);
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function save(key: string, file: string, value: unknown): Promise<void> {
  if (kv) {
    await kv.set(key, value);
    return;
  }
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2));
}

export async function readAiCorrections(): Promise<AiCorrection[]> {
  const raw = await load(AI_CORRECTIONS_KEY, CORRECTIONS_FILE);
  const now = Date.now();
  return (Array.isArray(raw) ? raw : []).flatMap((c) => cleanAiCorrection(c, now) ?? []);
}

export async function readAiScore(): Promise<AiScore> {
  return cleanScore(await load(AI_SCORE_KEY, SCORE_FILE));
}

/**
 * One acted-on suggestion: counted for `day`, and kept as a correction when it was changed.
 * Read-modify-write: a lost race only drops one count or example.
 */
export async function recordFeedback(day: string, kept: number, correction: AiCorrection | null): Promise<void> {
  await Promise.all([
    readAiScore().then((s) => save(AI_SCORE_KEY, SCORE_FILE, bumpScore(s, day, kept, correction ? 1 : 0))),
    correction ? readAiCorrections().then((l) => save(AI_CORRECTIONS_KEY, CORRECTIONS_FILE, addAiCorrection(l, correction))) : null,
  ]);
}

export async function forgetAiCorrection(at: number, item: string): Promise<void> {
  await save(AI_CORRECTIONS_KEY, CORRECTIONS_FILE, removeAiCorrection(await readAiCorrections(), at, item));
}

/** The prompt block for one kind of suggestion, or "" (nothing learned yet, or no store). Never throws. */
export async function readCorrectionsBlock(source: FeedbackSource): Promise<string> {
  try {
    return correctionsBlock(await readAiCorrections(), source);
  } catch {
    return "";
  }
}
