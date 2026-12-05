import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Who may use `/api/mcp`. Fails closed at every step:
 * - no token configured: the MCP doesn't exist (404);
 * - on Vercel without `DASHBOARD_MCP_REMOTE=true`: same, so phase one stays on this computer;
 * - a browser request from another site: refused (403), like every write route;
 * - a missing or wrong `Authorization: Bearer <token>`: refused (401).
 * Pure apart from hashing, so tests cover each rule.
 */
export interface McpAccessSettings {
  token: string | undefined;
  remote: boolean;
  onVercel: boolean;
}

export type McpAccess = { ok: true } | { ok: false; status: 401 | 403 | 404; error: string };

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Equal-time comparison, so response timing says nothing about how much of a guess was right. */
export function sameSecret(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

export function mcpAccess(headers: Headers, settings: McpAccessSettings): McpAccess {
  if (!settings.token || (settings.onVercel && !settings.remote)) return { ok: false, status: 404, error: "Not found." };

  // MCP clients don't send Origin; a web page does. Any page other than the dashboard's own is refused,
  // which also covers DNS rebinding alongside `proxy.ts`'s host check.
  const origin = headers.get("origin");
  if (origin) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      /* "null" and junk are foreign */
    }
    if (!originHost || originHost !== headers.get("host")) return { ok: false, status: 403, error: "Not allowed." };
  }

  const auth = headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)\s*$/i.exec(auth);
  if (!m || !sameSecret(m[1], settings.token)) return { ok: false, status: 401, error: "Missing or wrong token." };
  return { ok: true };
}
