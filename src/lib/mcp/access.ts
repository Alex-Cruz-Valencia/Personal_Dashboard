import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Who may use `/api/mcp`. Fails closed at every step:
 * - no token (main or read-only) and no Claude chat sign-in configured: the MCP doesn't exist (404);
 * - on Vercel without `DASHBOARD_MCP_REMOTE=true`: same, so a stray env var can't open it;
 * - a browser request from another site: refused (403), like every write route;
 * - the read-only token (`DASHBOARD_MCP_READ_TOKEN`): in, reads only (`via: "read"`). Checked first, so
 *   a read token set to the same value as the main one still only reads;
 * - the local token (`DASHBOARD_MCP_TOKEN`, Claude Code): in;
 * - any other bearer, with sign-in on: the route checks it against the store (`via: "chat"`);
 * - otherwise: refused (401).
 * Pure apart from hashing, so tests cover each rule.
 */
export interface McpAccessSettings {
  token: string | undefined;
  /** A second token that only ever reads, even with task writes on. */
  readToken?: string;
  /** Claude chat's sign-in is configured (`lib/mcp/oauth.ts`). */
  oauth?: boolean;
  remote: boolean;
  onVercel: boolean;
}

export type McpAccess =
  | { ok: true; via: "token" | "read" }
  /** Not the local token: an access token from Claude chat's sign-in, if the store knows it. */
  | { ok: "check"; bearer: string }
  | { ok: false; status: 401 | 403 | 404; error: string };

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Equal-time comparison, so response timing says nothing about how much of a guess was right. */
export function sameSecret(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

export function mcpAccess(headers: Headers, settings: McpAccessSettings): McpAccess {
  if ((!settings.token && !settings.readToken && !settings.oauth) || (settings.onVercel && !settings.remote)) return { ok: false, status: 404, error: "Not found." };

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
  if (m && settings.readToken && sameSecret(m[1], settings.readToken)) return { ok: true, via: "read" };
  if (m && settings.token && sameSecret(m[1], settings.token)) return { ok: true, via: "token" };
  if (m && settings.oauth) return { ok: "check", bearer: m[1] };
  return { ok: false, status: 401, error: "Missing or wrong token." };
}
