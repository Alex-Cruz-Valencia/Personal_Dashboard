import "server-only";
import { Redis } from "@upstash/redis";
import { config } from "@/lib/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ACCESS_SECONDS,
  CODE_SECONDS,
  hashSecret,
  isCode,
  isGrant,
  isIssued,
  isPending,
  newSecret,
  oauthSettings,
  PENDING_SECONDS,
  REFRESH_SECONDS,
  type CodeRecord,
  type Grant,
  type OAuthSettings,
  type PendingAuth,
} from "./oauth";

/**
 * Where Claude chat's sign-in lives: the pending request while you look at the Allow page, the
 * one-time code, the tokens (hashed) and the grant they hang from. Redis, shared by the MCP-only
 * and private deployments; the `.data/` file only on this computer, for trying it out.
 * Never the dashboard's data, only the sign-in.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const P = "dashboard:mcp:oauth:";
const GRANT = `${P}grant`;
const FILE = join(process.cwd(), ".data", "mcp-oauth.json");

/** This deployment's sign-in settings, or null when Claude chat's connector isn't set up (or can't be stored). */
export function oauthConfig(): OAuthSettings | null {
  return oauthStoreUsable() ? oauthSettings(config.mcp.oauth) : null;
}

/** Two deployments must see the same store, and a serverless file doesn't last: Redis or nothing there. */
export const oauthStoreUsable = () => Boolean(kv) || !process.env.VERCEL;

type Entry = { v: unknown; exp: number | null };

async function readFileStore(): Promise<Record<string, Entry>> {
  try {
    const all = JSON.parse(await readFile(FILE, "utf8")) as Record<string, Entry>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, e]) => e.exp === null || e.exp > now));
  } catch {
    return {};
  }
}
async function writeFileStore(all: Record<string, Entry>) {
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(FILE, JSON.stringify(all));
}

async function get(key: string): Promise<unknown> {
  if (kv) return kv.get<unknown>(key);
  return (await readFileStore())[key]?.v ?? null;
}
async function set(key: string, v: unknown, seconds: number | null) {
  if (kv) {
    await (seconds ? kv.set(key, v, { ex: seconds }) : kv.set(key, v));
    return;
  }
  const all = await readFileStore();
  all[key] = { v, exp: seconds ? Date.now() + seconds * 1000 : null };
  await writeFileStore(all);
}
/** Read and delete in one step, so a code or refresh token works once even if two requests race. */
async function take(key: string): Promise<unknown> {
  if (kv) return kv.getdel<unknown>(key);
  const all = await readFileStore();
  const v = all[key]?.v ?? null;
  delete all[key];
  await writeFileStore(all);
  return v;
}
async function del(key: string) {
  if (kv) {
    await kv.del(key);
    return;
  }
  const all = await readFileStore();
  delete all[key];
  await writeFileStore(all);
}

function requireStore() {
  if (!oauthStoreUsable()) throw new Error("Claude chat sign-in needs Redis on Vercel.");
}

/** Kept by a random id in the Allow page's address, for ten minutes. */
export async function savePending(pending: PendingAuth): Promise<string> {
  requireStore();
  const id = newSecret();
  await set(`${P}req:${hashSecret(id)}`, pending, PENDING_SECONDS);
  return id;
}
export async function readPending(id: string): Promise<PendingAuth | null> {
  const v = await get(`${P}req:${hashSecret(id)}`);
  return isPending(v) ? v : null;
}
export async function takePending(id: string): Promise<PendingAuth | null> {
  const v = await take(`${P}req:${hashSecret(id)}`);
  return isPending(v) ? v : null;
}

export async function readGrant(): Promise<Grant | null> {
  if (!oauthStoreUsable()) return null;
  const v = await get(GRANT);
  return isGrant(v) ? v : null;
}

/** Approving keeps the existing grant if there is one, so a second Allow doesn't sign out the first. */
export async function approve(pending: PendingAuth): Promise<string> {
  requireStore();
  let grant = await readGrant();
  if (!grant) {
    grant = { id: newSecret(), createdAt: Date.now() };
    await set(GRANT, grant, null);
  }
  const code = newSecret();
  const record: CodeRecord = { grant: grant.id, redirectUri: pending.redirectUri, codeChallenge: pending.codeChallenge };
  await set(`${P}code:${hashSecret(code)}`, record, CODE_SECONDS);
  return code;
}

export async function takeCode(code: string): Promise<CodeRecord | null> {
  const v = await take(`${P}code:${hashSecret(code)}`);
  return isCode(v) ? v : null;
}

/** A fresh access and refresh token for this grant. */
export async function issueTokens(grant: string): Promise<{ access: string; refresh: string }> {
  const access = newSecret();
  const refresh = newSecret();
  await set(`${P}at:${hashSecret(access)}`, { grant }, ACCESS_SECONDS);
  await set(`${P}rt:${hashSecret(refresh)}`, { grant }, REFRESH_SECONDS);
  return { access, refresh };
}

/** The grant a refresh token belongs to, using it up. Null when it's unknown or the grant was disconnected. */
export async function takeRefresh(refresh: string): Promise<string | null> {
  const v = await take(`${P}rt:${hashSecret(refresh)}`);
  if (!isIssued(v)) return null;
  const grant = await readGrant();
  return grant && grant.id === v.grant ? v.grant : null;
}

/** Whether a bearer token is a live access token of the current grant. */
export async function accessTokenOk(token: string): Promise<boolean> {
  if (!oauthStoreUsable() || token.length < 20 || token.length > 200) return false;
  const v = await get(`${P}at:${hashSecret(token)}`);
  if (!isIssued(v)) return false;
  const grant = await readGrant();
  return Boolean(grant) && grant!.id === v.grant;
}

/** Disconnect: every token of the old grant stops working at once, since each check reads the grant. */
export async function revokeGrant(): Promise<void> {
  requireStore();
  await del(GRANT);
}
