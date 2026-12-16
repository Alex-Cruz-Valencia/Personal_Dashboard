import "server-only";
import { loginConfig } from "./login";
import { classifyProbe, combine, isHosted, probeUrls, protectionWithoutProbe, type ProbeResult, type Protection } from "./protection";

/** Clear answers last ten minutes; "couldn't verify" is never kept, so Check again really checks. */
const KEEP_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: Protection }>();

async function probe(url: string): Promise<ProbeResult> {
  try {
    // Server-side fetch: no cookies, no Vercel bypass token, no redirects followed.
    const res = await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      headers: { "user-agent": "morning-dashboard-protection-check" },
      signal: AbortSignal.timeout(6000),
    });
    const body = res.status === 200 ? (await res.text()).slice(0, 2000) : "";
    return classifyProbe(url, { status: res.status, location: res.headers.get("location"), body });
  } catch {
    return { result: "unknown", url, why: "didn't answer" };
  }
}

/**
 * Is this deployment protected? `host` and `proto` are the request's own; on Vercel the production
 * domain is checked too. The built-in login or a proxy header needs no probe: proxy.ts enforces them.
 */
export async function checkProtection({ host, proto, force = false }: { host: string | null; proto: string | null; force?: boolean }): Promise<Protection> {
  const login = loginConfig(process.env);
  const known = protectionWithoutProbe({
    hosted: isHosted(Boolean(process.env.VERCEL), host),
    allowPublic: process.env.DASHBOARD_ALLOW_PUBLIC === "true",
    login: login.mode === "on" ? (login.password ? "password" : "proxy") : login.mode,
  });
  if (known) return known;

  const urls = probeUrls({ productionHost: process.env.VERCEL_PROJECT_PRODUCTION_URL, host, proto });
  const key = urls.join(" ");
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < KEEP_MS) return hit.value;
  const value = combine(await Promise.all(urls.map(probe)));
  if (value.state === "unknown") cache.delete(key);
  else cache.set(key, { at: Date.now(), value });
  return value;
}

/** The scheme a request arrived with, as the host in front reports it. */
export function requestProto(headers: Headers, fallback: string): string {
  const fwd = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return fwd === "http" || fwd === "https" ? fwd : fallback.replace(":", "");
}
