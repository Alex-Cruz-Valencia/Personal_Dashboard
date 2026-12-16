import { hostAllowed } from "./allowed-hosts";

/**
 * Is this hosted dashboard really behind a sign-in (C55)? Vercel's standard protection leaves the
 * production and custom domains open, and nothing else stops a stranger from reading a connected
 * calendar and inbox. Before Google may connect, the server asks its own public addresses for
 * {@link PROBE_PATH} with no cookies: a sign-in (401/403, or a redirect elsewhere) is protected,
 * the dashboard's own answer is open, anything else is "couldn't verify" and never "safe".
 */

/** Answers the marker below; the sign-in in front of the deployment decides who reaches it. */
export const PROBE_PATH = "/api/protection/ping";
export const PROBE_MARKER = "morning-dashboard-unprotected";

export const SETUP_LOCK_DOWN = "https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/blob/main/docs/SETUP.md#2-lock-it-down-hosted-only";

export type ProbeResult = { result: "open" | "protected" | "unknown"; url: string; why: string };

export type Protection =
  /** Running on this machine: the Host check in proxy.ts already keeps others out. */
  | { state: "local" }
  /** The built-in login or a trusted proxy header guards every request (proxy.ts). */
  | { state: "login"; how: "password" | "proxy" }
  /** DASHBOARD_ALLOW_PUBLIC=true: the owner skipped the check on purpose. */
  | { state: "override" }
  | { state: "protected"; urls: string[] }
  | { state: "open"; url: string }
  | { state: "unknown"; why: string };

/** Hosted means Vercel, or a Host that isn't this machine (listed in ALLOWED_HOSTS). */
export function isHosted(vercel: boolean, host: string | null): boolean {
  return vercel || !hostAllowed(host);
}

/** The addresses to try: the production domain and the one this request came in on, once each. */
export function probeUrls(input: { productionHost?: string | null; host: string | null; proto: string | null }): string[] {
  const out = new Set<string>();
  const clean = (h: string | null | undefined) => (h && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(h.trim()) ? h.trim().toLowerCase() : null);
  const prod = clean(input.productionHost);
  if (prod) out.add(`https://${prod}${PROBE_PATH}`);
  const host = clean(input.host);
  if (host) out.add(`${input.proto === "http" ? "http" : "https"}://${host}${PROBE_PATH}`);
  return [...out];
}

/** One cookie-less answer, read. */
export function classifyProbe(url: string, res: { status: number; location: string | null; body: string }): ProbeResult {
  if (res.status === 200 && res.body.includes(PROBE_MARKER)) return { result: "open", url, why: "answered without a sign-in" };
  if (res.status === 401 || res.status === 403) return { result: "protected", url, why: "asked for a sign-in" };
  if (res.status >= 300 && res.status < 400 && res.location) {
    let to: URL;
    try {
      to = new URL(res.location, url);
    } catch {
      return { result: "unknown", url, why: "sent an unreadable redirect" };
    }
    const from = new URL(url);
    // http → https on the same address isn't a sign-in; anything else (Vercel's SSO, Access, /login) is.
    if (to.host === from.host && to.pathname === from.pathname) return { result: "unknown", url, why: "only redirected to itself" };
    return { result: "protected", url, why: "redirected to a sign-in" };
  }
  return { result: "unknown", url, why: `answered ${res.status}` };
}

/** All answers together: one open address is enough to block; any unclear one blocks too. */
export function combine(results: readonly ProbeResult[]): Protection {
  const open = results.find((r) => r.result === "open");
  if (open) return { state: "open", url: open.url.replace(PROBE_PATH, "") };
  const unclear = results.find((r) => r.result === "unknown");
  if (unclear || !results.length) return { state: "unknown", why: unclear ? `${unclear.url.replace(PROBE_PATH, "")} ${unclear.why}` : "no public address to check" };
  return { state: "protected", urls: results.map((r) => r.url.replace(PROBE_PATH, "")) };
}

/** Whether Connect Google may start. */
export function mayConnect(p: Protection): boolean {
  return p.state === "local" || p.state === "login" || p.state === "override" || p.state === "protected";
}

/** The decision before any probe: which states need none. */
export function protectionWithoutProbe(input: {
  hosted: boolean;
  allowPublic: boolean;
  login: "off" | "password" | "proxy" | "broken";
}): Protection | null {
  if (!input.hosted) return { state: "local" };
  if (input.login === "password" || input.login === "proxy") return { state: "login", how: input.login };
  if (input.allowPublic) return { state: "override" };
  return null;
}

/** The explanation for a blocked Connect, in words. */
export function blockedText(p: Protection): string | null {
  if (p.state === "open") {
    return `Anyone with your address can open this dashboard: ${p.url} answered without a sign-in. Connecting Google is blocked, because your calendar and inbox would be public too. Turn on Vercel Authentication for production (or the built-in login), then check again.`;
  }
  if (p.state === "unknown") {
    return `Couldn't verify that this dashboard is behind a sign-in (${p.why}). Connecting Google stays blocked until a check passes.`;
  }
  return null;
}
