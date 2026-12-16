import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { McpCall, McpVia } from "@/lib/connections";

/**
 * When Claude last called the dashboard's MCP server, and which tool: the Connections window
 * shows it, so you can tell the MCP is doing its work. Only the time and the tool's name are kept,
 * never arguments or results. Redis when configured (shared with the deployment), else the
 * gitignored `.data/` folder locally.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const KEY = "dashboard:mcp:last-call";
const FILE = join(process.cwd(), ".data", "mcp-last-call.json");
const KEEP_SECONDS = 30 * 86_400;

export const storeKind = (): "redis" | "file" => (kv ? "redis" : "file");

const valid = (v: unknown): v is McpCall =>
  Boolean(v) &&
  typeof (v as McpCall).at === "number" &&
  typeof (v as McpCall).tool === "string" &&
  /^[a-z_]{1,40}$/.test((v as McpCall).tool) &&
  ((v as McpCall).via === undefined || (v as McpCall).via === "token" || (v as McpCall).via === "read" || (v as McpCall).via === "chat");

export async function readMcpLastCall(): Promise<McpCall | null> {
  if (kv) {
    const v = await kv.get<unknown>(KEY);
    return valid(v) ? v : null;
  }
  try {
    const v = JSON.parse(await readFile(FILE, "utf8")) as unknown;
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

/** Remember this call. `tool` must be one of the server's own tool names. */
export async function recordMcpCall(tool: string, via: McpVia): Promise<void> {
  const call: McpCall = { at: Date.now(), tool, via };
  if (!valid(call)) return;
  if (kv) {
    await kv.set(KEY, call, { ex: KEEP_SECONDS });
    return;
  }
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(call));
}
