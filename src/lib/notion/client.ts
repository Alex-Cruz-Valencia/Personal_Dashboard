/**
 * Server-only Notion client for the in-tray. An internal integration's token, which sees only the
 * databases shared with it. Every call is checked against `assertNotionAllowed` first, carries a
 * timeout, and never logs what it reads (notes are private writing). Errors name the call and a
 * status only, which `source-issues.ts` turns into a fixable notice.
 */

import "server-only";
import { config } from "@/lib/config";
import { assertNotionAllowed } from "./parse";

const BASE = "https://api.notion.com/v1";
/** The API version with data sources, which is what a database's rows live in now. */
const VERSION = "2025-09-03";
const TIMEOUT_MS = 15_000;

export async function notion<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  assertNotionAllowed(method, path, body);
  const token = config.notion.token;
  if (!token) throw new Error("Notion isn't configured (NOTION_TOKEN)");
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "notion-version": VERSION,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Notion ${method} /${path.split("/")[1]} responded ${res.status}`);
  return (await res.json()) as T;
}
