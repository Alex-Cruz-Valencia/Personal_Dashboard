import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { addToLog, LOG_KEEP_DAYS, LOG_MAX, pruneLog, type McpLogEntry } from "./access-log";

/**
 * Where the MCP access log lives (`access-log.ts` has the rules): a Redis list when configured,
 * capped at `LOG_MAX` and expiring 14 days after the last call, else the gitignored `.data/` folder.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const KEY = "dashboard:mcp:log";
const FILE = join(process.cwd(), ".data", "mcp-log.json");

async function readFileLog(): Promise<unknown[]> {
  try {
    const v = JSON.parse(await readFile(FILE, "utf8")) as unknown;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Newest first, only entries inside the 14 days. */
export async function readMcpLog(now = Date.now()): Promise<McpLogEntry[]> {
  if (kv) return pruneLog(await kv.lrange<unknown>(KEY, 0, LOG_MAX - 1), now);
  return pruneLog(await readFileLog(), now);
}

export async function appendMcpLog(entry: McpLogEntry): Promise<void> {
  if (kv) {
    const p = kv.pipeline();
    p.lpush(KEY, entry);
    p.ltrim(KEY, 0, LOG_MAX - 1);
    p.expire(KEY, LOG_KEEP_DAYS * 86_400);
    await p.exec();
    return;
  }
  const next = addToLog(await readFileLog(), entry, Date.now());
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(next));
}
