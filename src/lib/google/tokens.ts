/**
 * Token store for the Google OAuth flow.
 *
 * Single-user dashboard, so this is one JSON blob under a fixed key — no
 * per-user table needed. Two backends, chosen automatically by which env
 * vars are set:
 *
 *  - **Upstash Redis**, required on serverless hosts (whose filesystem
 *    doesn't persist between invocations). Reads either var-name pair:
 *    `UPSTASH_REDIS_REST_URL`/`_TOKEN` (Upstash's own naming, e.g. a raw
 *    Upstash account) or `KV_REST_API_URL`/`KV_REST_API_TOKEN` (what the
 *    Vercel Marketplace "Upstash for Redis" integration actually injects —
 *    kept for compatibility with the old first-party Vercel KV).
 *  - A gitignored local file (`.data/google-tokens.json`), otherwise — fine
 *    for local dev, or any host with a persistent disk.
 *
 * Either way, every browser you point at the dashboard sees live data and it
 * survives a cookie clear, since neither store is scoped to the browser.
 */

import "server-only";
import { Redis } from "@upstash/redis";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertNoSend } from "./no-send";
import { GoogleApiDisabledError, GoogleAuthError, refreshAccessToken, type GoogleTokens } from "./oauth";
import { isRateLimited, Limiter, RATE_RETRIES, retryDelayMs } from "./rate-limit";
import { retryOnDroppedConnection } from "./retry";
import { isServiceDisabled, withConnectedAt } from "./sign-in-help";

const TOKEN_FILE = join(process.cwd(), ".data", "google-tokens.json");
const REDIS_KEY = "dashboard:google-tokens";

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

// No in-memory cache: Next dev/runtime spreads requests across worker
// processes (and serverless spreads them across instances entirely), and a
// stale "not connected" read must never stick. Both backends are cheap
// enough to hit on every call.
export async function readGoogleTokens(): Promise<GoogleTokens | null> {
  if (kv) return (await kv.get<GoogleTokens>(REDIS_KEY)) ?? null;
  try {
    const raw = await readFile(TOKEN_FILE, "utf8");
    return JSON.parse(raw) as GoogleTokens;
  } catch {
    return null;
  }
}

export async function writeGoogleTokens(tokens: GoogleTokens): Promise<void> {
  if (kv) {
    await kv.set(REDIS_KEY, tokens);
    return;
  }
  await mkdir(dirname(TOKEN_FILE), { recursive: true });
  // Renamed into place, so a reader never catches a half-written file.
  const temp = `${TOKEN_FILE}.${process.pid}.${Date.now()}`;
  await writeFile(temp, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  await rename(temp, TOKEN_FILE);
}

export async function clearGoogleTokens(): Promise<void> {
  if (kv) {
    await kv.del(REDIS_KEY);
    return;
  }
  await rm(TOKEN_FILE, { force: true });
}

let refreshing: Promise<GoogleTokens> | null = null;

/** A page render starts dozens of calls at once; they should share one refresh, not race. */
function refreshOnce(refreshToken: string, connectedAt?: number): Promise<GoogleTokens> {
  refreshing ??= refreshAccessToken(refreshToken)
    .then(async (fresh) => {
      // A refresh doesn't restart Google's 7-day count, so the consent date carries over.
      const kept = withConnectedAt(fresh, connectedAt);
      await writeGoogleTokens(kept);
      return kept;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * A valid access token, refreshing (and persisting) when it's within 60s of
 * expiry. Throws when Google is not connected.
 */
export async function getGoogleAccessToken(): Promise<string> {
  const tokens = await readGoogleTokens();
  if (!tokens) throw new GoogleAuthError("Google not connected");

  if (tokens.expiresAt - Date.now() > 60_000) {
    return tokens.accessToken;
  }
  if (!tokens.refreshToken) {
    throw new GoogleAuthError("Google access token expired and no refresh token is stored");
  }
  return (await refreshOnce(tokens.refreshToken, tokens.connectedAt)).accessToken;
}

/**
 * `fetch` for Google APIs: attaches the access token and, if Google rejects
 * it (401), refreshes once, persists the new token and retries. The stored
 * expiry isn't proof a token still works — Google can invalidate an access
 * token early, and without this the dashboard kept sending a dead token
 * (sample mail, no calendar) until its recorded expiry passed.
 */
/** A Google call that hangs would hold the whole page render; give up instead. */
const GOOGLE_TIMEOUT_MS = 15_000;

export async function googleFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  assertNoSend(input, init.method); // mail is only ever drafted here, never sent, and never deleted
  const send = (token: string) =>
    retryOnDroppedConnection(
      () =>
        fetch(input, {
          ...init,
          signal: init.signal ?? AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
          headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
        }),
      init,
    );

  const call = async () => {
    const res = await send(await getGoogleAccessToken());
    if (res.status !== 401) return res;

    const tokens = await readGoogleTokens();
    if (!tokens?.refreshToken) return res;
    return send((await refreshOnce(tokens.refreshToken, tokens.connectedAt)).accessToken);
  };
  const run = isGmail(input) ? () => gmailReads.run(call) : call;

  for (let attempt = 0; ; attempt++) {
    const res = await run();
    if (res.status !== 403 && res.status !== 429) return res;
    const body = await res.clone().json().catch(() => null);
    // Not a credentials problem: reconnecting wouldn't help, so say which switch is off.
    if (res.status === 403 && isServiceDisabled(body)) throw new GoogleApiDisabledError(new URL(input).hostname);
    if (!isRateLimited(res.status, body)) return res;
    if (attempt >= RATE_RETRIES) return asRateLimit(res, body);
    await new Promise((r) => setTimeout(r, retryDelayMs(attempt, res.headers.get("retry-after"))));
  }
}

/**
 * Gmail limits each user's reads per second, and one page render asks for Messages (up to 100
 * emails), Waiting and Clarify at once. Queuing every Gmail read in this instance behind one
 * limiter keeps a render, or a few quick reloads, under that limit.
 */
const GMAIL_PARALLEL = 8;
const gmailReads = new Limiter(GMAIL_PARALLEL);

function isGmail(input: string | URL): boolean {
  return new URL(input).hostname === "gmail.googleapis.com";
}

/**
 * Gmail says "slow down" with a 403. Callers report a 403 as rejected credentials (with a
 * Reconnect link), so a limit that outlasts the retries is handed back as the 429 it means.
 */
function asRateLimit(res: Response, body: unknown): Response {
  if (res.status === 429) return res;
  const headers = new Headers({ "content-type": "application/json" });
  const retryAfter = res.headers.get("retry-after");
  if (retryAfter) headers.set("retry-after", retryAfter);
  return new Response(body == null ? null : JSON.stringify(body), { status: 429, statusText: "Too Many Requests", headers });
}

/** When the stored sign-in was granted, or null (not connected, or saved before the date was kept). */
export async function readGoogleConnectedAt(): Promise<number | null> {
  const t = await readGoogleTokens();
  return typeof t?.connectedAt === "number" ? t.connectedAt : null;
}

export function isGoogleConnected(): Promise<boolean> {
  return readGoogleTokens().then((t) => t != null);
}
