import { createHash, randomBytes } from "node:crypto";
import { sameSecret } from "./access";

/**
 * OAuth for Claude chat's custom connector, so it can reach the dashboard's MCP server from
 * Anthropic's servers. Pure rules here; storage in `oauth-store.ts`, routes under
 * `/api/mcp/oauth/*` and `/.well-known/*`.
 *
 * Two deployments share one Redis:
 * - the MCP-only deployment (`DASHBOARD_MCP_ONLY=true`, no Vercel protection) serves `/api/mcp`, the
 *   metadata, `authorize` and `token`, and nothing else;
 * - the private deployment (behind Vercel Authentication) shows the Allow page. Only someone who
 *   can get past that protection can approve, so the sign-in rests on what already guards the inbox.
 *
 * One pre-registered client (the ID and secret pasted into Claude's connector settings), PKCE with
 * S256, codes once only, tokens stored hashed. Remote callers get read-only tools.
 */

export interface OAuthSettings {
  clientId: string;
  clientSecret: string;
  /** The MCP-only deployment's origin: the issuer, and where `/api/mcp` lives. */
  issuer: string;
  /** The private deployment's origin, where the Allow page is. */
  approveOrigin: string;
}

/** Where Claude sends the browser back to. Nothing else is accepted. */
export const REDIRECT_URIS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"] as const;

export const PENDING_SECONDS = 10 * 60;
export const CODE_SECONDS = 5 * 60;
export const ACCESS_SECONDS = 60 * 60;
export const REFRESH_SECONDS = 30 * 86_400;

/** An origin with no path, query or trailing slash; https unless it's this computer. */
export function cleanOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** All four values, or OAuth is off. A short secret is refused, so a placeholder can't open it. */
export function oauthSettings(env: { clientId?: string; clientSecret?: string; publicUrl?: string; approveUrl?: string }): OAuthSettings | null {
  const issuer = cleanOrigin(env.publicUrl);
  const approveOrigin = cleanOrigin(env.approveUrl) ?? issuer;
  if (!env.clientId || !/^[A-Za-z0-9._-]{8,100}$/.test(env.clientId)) return null;
  if (!env.clientSecret || env.clientSecret.length < 32) return null;
  if (!issuer || !approveOrigin) return null;
  return { clientId: env.clientId, clientSecret: env.clientSecret, issuer, approveOrigin };
}

export const resourceUrl = (s: OAuthSettings) => `${s.issuer}/api/mcp`;

/** RFC 9728: where Claude learns who signs it in. */
export function protectedResourceMetadata(s: OAuthSettings) {
  return {
    resource: resourceUrl(s),
    authorization_servers: [s.issuer],
    bearer_methods_supported: ["header"],
    scopes_supported: ["dashboard.read"],
    resource_name: "Personal Dashboard",
  };
}

/** RFC 8414. No registration endpoint: the one client is set up by hand. */
export function authServerMetadata(s: OAuthSettings) {
  return {
    issuer: s.issuer,
    authorization_endpoint: `${s.issuer}/api/mcp/oauth/authorize`,
    token_endpoint: `${s.issuer}/api/mcp/oauth/token`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
    scopes_supported: ["dashboard.read"],
  };
}

/** What `authorize` saw and checked, kept while you decide on the Allow page. */
export interface PendingAuth {
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  createdAt: number;
}

export type AuthorizeResult =
  | { ok: true; pending: PendingAuth }
  /** Before the redirect address is trusted: say so on the page, never redirect. */
  | { ok: false; show: string }
  /** After it is: send the error back to Claude. */
  | { ok: false; redirect: string };

const B64URL = /^[A-Za-z0-9_-]+$/;

export function parseAuthorize(params: URLSearchParams, s: OAuthSettings, now: number): AuthorizeResult {
  const redirectUri = params.get("redirect_uri") ?? "";
  if (params.get("client_id") !== s.clientId) return { ok: false, show: "Unknown client." };
  if (!(REDIRECT_URIS as readonly string[]).includes(redirectUri)) return { ok: false, show: "That return address isn't allowed." };

  const state = params.get("state");
  if (state !== null && state.length > 512) return { ok: false, show: "State is too long." };
  const back = (error: string) => ({ ok: false as const, redirect: withParams(redirectUri, { error, ...(state ? { state } : {}) }) });

  if (params.get("response_type") !== "code") return back("unsupported_response_type");
  const challenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || challenge.length < 43 || challenge.length > 128 || !B64URL.test(challenge)) return back("invalid_request");
  const resource = params.get("resource");
  if (resource && resource !== resourceUrl(s) && resource !== s.issuer && resource !== `${s.issuer}/`) return back("invalid_target");

  return { ok: true, pending: { redirectUri, codeChallenge: challenge, state, createdAt: now } };
}

export function withParams(url: string, params: Record<string, string>): string {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

/** RFC 7636, S256. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (verifier.length < 43 || verifier.length > 128 || !/^[A-Za-z0-9._~-]+$/.test(verifier)) return false;
  const computed = createHash("sha256").update(verifier).digest("base64url");
  return sameSecret(computed, challenge);
}

/** 256 random bits, URL-safe. */
export const newSecret = () => randomBytes(32).toString("base64url");

/** Stored instead of the secret itself, so a leaked store can't be replayed. */
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Client credentials from `client_secret_basic` or `client_secret_post`. */
export function clientCredentials(authorization: string | null, form: URLSearchParams): { id: string; secret: string } | null {
  const basic = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(authorization ?? "");
  if (basic) {
    const decoded = Buffer.from(basic[1], "base64").toString("utf8");
    const i = decoded.indexOf(":");
    if (i < 0) return null;
    // RFC 6749 2.3.1: both parts are form-encoded.
    try {
      return { id: decodeURIComponent(decoded.slice(0, i).replace(/\+/g, " ")), secret: decodeURIComponent(decoded.slice(i + 1).replace(/\+/g, " ")) };
    } catch {
      return null;
    }
  }
  const id = form.get("client_id");
  const secret = form.get("client_secret");
  return id && secret ? { id, secret } : null;
}

export function clientOk(creds: { id: string; secret: string } | null, s: OAuthSettings): boolean {
  return Boolean(creds) && creds!.id === s.clientId && sameSecret(creds!.secret, s.clientSecret);
}

/** The approval Claude chat holds: one at a time. Disconnect deletes it, and every token with it. */
export interface Grant {
  id: string;
  createdAt: number;
}

/** What a code or token points back to. */
export interface Issued {
  grant: string;
}

export interface CodeRecord extends Issued {
  redirectUri: string;
  codeChallenge: string;
}

export const isGrant = (v: unknown): v is Grant => Boolean(v) && typeof (v as Grant).id === "string" && typeof (v as Grant).createdAt === "number";
export const isIssued = (v: unknown): v is Issued => Boolean(v) && typeof (v as Issued).grant === "string";
export const isCode = (v: unknown): v is CodeRecord =>
  isIssued(v) && typeof (v as CodeRecord).redirectUri === "string" && typeof (v as CodeRecord).codeChallenge === "string";
export const isPending = (v: unknown): v is PendingAuth =>
  Boolean(v) &&
  typeof (v as PendingAuth).redirectUri === "string" &&
  (REDIRECT_URIS as readonly string[]).includes((v as PendingAuth).redirectUri) &&
  typeof (v as PendingAuth).codeChallenge === "string" &&
  typeof (v as PendingAuth).createdAt === "number";

/** A token answer, per RFC 6749 5.1. */
export function tokenAnswer(access: string, refresh: string) {
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: "dashboard.read" };
}

/** Where the 401 points Claude to start signing in. */
export const challengeHeader = (s: OAuthSettings) => `Bearer resource_metadata="${s.issuer}/.well-known/oauth-protected-resource"`;

/** The paths the MCP-only deployment answers; everything else is a 404 there. */
export function mcpOnlyPath(pathname: string): boolean {
  return (
    pathname === "/api/mcp" ||
    pathname === "/api/mcp/oauth/authorize" ||
    pathname === "/api/mcp/oauth/token" ||
    /^\/\.well-known\/oauth-(protected-resource|authorization-server)(\/.*)?$/.test(pathname)
  );
}
