import { createHash, createHmac, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

/**
 * The optional built-in login (C56). Off unless the deployment sets a password or a trusted
 * proxy header; `src/proxy.ts` then lets no page or API route through without one of them.
 *
 * - `DASHBOARD_PASSWORD` (plain) or `DASHBOARD_PASSWORD_HASH` (`npm run login:hash`), plus
 *   `DASHBOARD_SESSION_SECRET` (32+ characters) that signs the session cookie.
 * - `DASHBOARD_TRUST_PROXY_HEADER`: a header an auth proxy in front (Cloudflare Access, Tailscale
 *   Serve, authentik) sets after its own sign-in. Any non-empty value passes.
 *
 * Anything set but wrong is "broken", and a broken login answers every request with an error
 * instead of falling open. Nothing here reads a secret into a `NEXT_PUBLIC_` variable.
 */

export const SESSION_COOKIE = "dash_session";
export const SESSION_DAYS = 30;
const MIN_PASSWORD = 10;
const MIN_SECRET = 32;
export const MAX_PASSWORD_INPUT = 1024;

export type Password = { kind: "plain"; value: string } | { kind: "hash"; n: number; r: number; p: number; salt: Buffer; hash: Buffer };

export type LoginConfig =
  | { mode: "off" }
  | { mode: "broken"; problem: string }
  | {
      mode: "on";
      /** Null when only the proxy header signs people in. */
      password: Password | null;
      secret: string;
      header: string | null;
      /** Changes with the password or secret, so changing either signs every browser out. */
      fingerprint: string;
    };

type Env = Record<string, string | undefined>;

/** Headers a browser or Vercel can set themselves: trusting one of them would trust anybody. */
const UNSAFE_HEADERS = new Set(["host", "cookie", "origin", "referer", "user-agent", "authorization", "content-type", "content-length", "connection", "forwarded"]);

export function parseHash(raw: string): Extract<Password, { kind: "hash" }> | null {
  const parts = raw.trim().split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0)) return null;
  if (n < 16384 || (n & (n - 1)) !== 0 || r > 32 || p > 16) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const hash = Buffer.from(parts[5], "base64url");
  if (salt.length < 16 || hash.length < 32) return null;
  return { kind: "hash", n, r, p, salt, hash };
}

export function loginConfig(env: Env): LoginConfig {
  const plain = env.DASHBOARD_PASSWORD ?? "";
  const hashRaw = env.DASHBOARD_PASSWORD_HASH?.trim() ?? "";
  const secret = env.DASHBOARD_SESSION_SECRET ?? "";
  const headerRaw = env.DASHBOARD_TRUST_PROXY_HEADER?.trim() ?? "";
  const leaked = Object.keys(env).find((k) => /^NEXT_PUBLIC_DASHBOARD_(PASSWORD|SESSION_SECRET)/.test(k) && env[k]);
  if (leaked) return { mode: "broken", problem: `${leaked} would be sent to every browser; remove it and use the name without NEXT_PUBLIC_` };
  if (!plain && !hashRaw && !headerRaw) return { mode: "off" };

  let header: string | null = null;
  if (headerRaw) {
    const name = headerRaw.toLowerCase();
    if (!/^[a-z0-9-]{1,64}$/.test(name)) return { mode: "broken", problem: "DASHBOARD_TRUST_PROXY_HEADER isn't a header name" };
    if (UNSAFE_HEADERS.has(name) || name.startsWith("x-forwarded-") || name.startsWith("sec-") || name.startsWith("x-vercel-") || name.startsWith("accept")) {
      return { mode: "broken", problem: "DASHBOARD_TRUST_PROXY_HEADER names a header any browser or host can set" };
    }
    header = name;
  }

  let password: Password | null = null;
  if (plain && hashRaw) return { mode: "broken", problem: "Set DASHBOARD_PASSWORD or DASHBOARD_PASSWORD_HASH, not both" };
  if (plain) {
    if (plain.length < MIN_PASSWORD) return { mode: "broken", problem: `DASHBOARD_PASSWORD needs at least ${MIN_PASSWORD} characters` };
    password = { kind: "plain", value: plain };
  } else if (hashRaw) {
    password = parseHash(hashRaw);
    if (!password) return { mode: "broken", problem: "DASHBOARD_PASSWORD_HASH isn't a hash from npm run login:hash" };
  }
  if (password && secret.length < MIN_SECRET) {
    return { mode: "broken", problem: `DASHBOARD_SESSION_SECRET needs at least ${MIN_SECRET} characters when a password is set` };
  }
  const fingerprint = createHash("sha256")
    .update(password?.kind === "plain" ? `p:${password.value}` : password ? `h:${hashRaw}` : "none")
    .update(`\0${secret}`)
    .digest("base64url")
    .slice(0, 16);
  return { mode: "on", password, secret, header, fingerprint };
}

const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("base64url");

/** `v1.<expires ms>.<signature>`: nothing secret inside, and nothing a browser can forge. */
export function makeSession(cfg: Extract<LoginConfig, { mode: "on" }>, now: number): { value: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 24 * 3600;
  const exp = now + maxAge * 1000;
  return { value: `v1.${exp}.${sign(cfg.secret, `v1.${exp}.${cfg.fingerprint}`)}`, maxAge };
}

export function validSession(cfg: Extract<LoginConfig, { mode: "on" }>, value: string | undefined | null, now: number): boolean {
  if (!value || !cfg.password || value.length > 200) return false;
  const m = /^v1\.(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!m) return false;
  if (Number(m[1]) <= now) return false;
  const want = Buffer.from(sign(cfg.secret, `v1.${m[1]}.${cfg.fingerprint}`));
  const got = Buffer.from(m[2]);
  return got.length === want.length && timingSafeEqual(got, want);
}

function scrypt(input: string, salt: Buffer, len: number, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(input, salt, len, { N: n, r, p, maxmem: 256 * n * r + 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** Compared in constant time either way: HMACs of equal length for a plain password, scrypt for a hash. */
export async function checkPassword(cfg: Extract<LoginConfig, { mode: "on" }>, input: string): Promise<boolean> {
  const pw = cfg.password;
  if (!pw || !input || input.length > MAX_PASSWORD_INPUT) return false;
  if (pw.kind === "plain") {
    const a = createHmac("sha256", cfg.secret).update(input).digest();
    const b = createHmac("sha256", cfg.secret).update(pw.value).digest();
    return timingSafeEqual(a, b);
  }
  const got = await scrypt(input, pw.salt, pw.hash.length, pw.n, pw.r, pw.p);
  return timingSafeEqual(got, pw.hash);
}

/** What `npm run login:hash` prints (the script mirrors this). */
export async function hashPassword(input: string, salt: Buffer, n = 16384, r = 8, p = 1): Promise<string> {
  const key = await scrypt(input, salt, 32, n, r, p);
  return `scrypt:${n}:${r}:${p}:${salt.toString("base64url")}:${key.toString("base64url")}`;
}

/**
 * Paths that answer without a session: the login page and its routes, and the MCP endpoints Claude
 * reaches with its own bearer token or OAuth (they keep their own guards; Claude can't hold a cookie).
 */
export function openPath(pathname: string, mcpPath: (p: string) => boolean): boolean {
  return pathname === "/login" || pathname === "/api/login" || pathname === "/api/login/logout" || mcpPath(pathname);
}

export type Gate = { kind: "pass" } | { kind: "login"; to: string } | { kind: "deny"; status: 401 | 503; message: string };

/** The proxy's whole decision for one request, given what it carries. */
export function gate(
  cfg: LoginConfig,
  req: { pathname: string; search: string; cookie: string | undefined; headerValue: string | null },
  mcpPath: (p: string) => boolean,
  now: number,
): Gate {
  if (cfg.mode === "off") return { kind: "pass" };
  if (cfg.mode === "broken") return { kind: "deny", status: 503, message: `Sign-in is misconfigured: ${cfg.problem}. Fix it in the environment and redeploy.` };
  if (openPath(req.pathname, mcpPath)) return { kind: "pass" };
  if (cfg.header && req.headerValue?.trim()) return { kind: "pass" };
  if (validSession(cfg, req.cookie, now)) return { kind: "pass" };
  if (req.pathname.startsWith("/api/") || !cfg.password) {
    return { kind: "deny", status: 401, message: cfg.password ? "Sign in first." : "Sign in through the proxy in front of this dashboard." };
  }
  return { kind: "login", to: `/login?next=${encodeURIComponent(safeNext(req.pathname + req.search))}` };
}

/** Where to go after signing in: a path on this site only, never `//elsewhere` or a full URL. */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 512) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || /[\r\n\t]/.test(raw)) return "/";
  if (raw === "/login" || raw.startsWith("/login?") || raw.startsWith("/api/login")) return "/";
  return raw;
}

/**
 * Failed sign-ins, kept in memory: 5 per address per 15 minutes, and 50 overall so a spread of
 * addresses can't try forever either. Per server instance; a success clears that address.
 */
export class LoginLimiter {
  private fails = new Map<string, number[]>();
  constructor(
    private perKey = 5,
    private overall = 50,
    private windowMs = 15 * 60_000,
  ) {}

  private recent(key: string, now: number): number[] {
    const list = (this.fails.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length) this.fails.set(key, list);
    else this.fails.delete(key);
    return list;
  }

  /** Null when a try is allowed, else the seconds until the next one. */
  blocked(key: string, now: number): number | null {
    const mine = this.recent(key, now);
    const all = this.recent("*", now);
    const full = mine.length >= this.perKey ? mine : all.length >= this.overall ? all : null;
    return full ? Math.max(1, Math.ceil((full[0] + this.windowMs - now) / 1000)) : null;
  }

  fail(key: string, now: number) {
    for (const k of [key, "*"]) this.fails.set(k, [...this.recent(k, now), now]);
    if (this.fails.size > 2000) {
      const oldest = this.fails.keys().next().value;
      if (oldest && oldest !== "*") this.fails.delete(oldest);
    }
  }

  clear(key: string) {
    this.fails.delete(key);
  }
}

/** The caller's address as the host reports it (Vercel's `x-forwarded-for` comes first). */
export function clientKey(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || headers.get("x-real-ip") || "unknown").slice(0, 64);
}
