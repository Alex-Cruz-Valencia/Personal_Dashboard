import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** proxy.ts reads its env once at load, so each case imports a fresh copy under its own env. */
async function loadProxy(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return (await import("./proxy")).proxy;
}

const req = (path: string, host = "localhost:3000", headers: Record<string, string> = {}) =>
  new NextRequest(`http://${host}${path}`, { headers: { host, ...headers } });

afterEach(() => vi.unstubAllEnvs());

const PATHS = ["/", "/settings/connections", "/health", "/api/tasks/meta", "/api/auth/google", "/api/mcp", "/login"];

describe("proxy without any login settings", () => {
  it("passes every page and route locally, exactly as before", async () => {
    const proxy = await loadProxy({});
    for (const p of PATHS) expect(proxy(req(p)).headers.get("x-middleware-next"), p).toBe("1");
  });

  it("still refuses a foreign Host off Vercel", async () => {
    const proxy = await loadProxy({});
    expect(proxy(req("/", "evil.test")).status).toBe(403);
  });

  it("passes everything on Vercel with no keys at all (the public demo)", async () => {
    const proxy = await loadProxy({ VERCEL: "1" });
    for (const p of PATHS) expect(proxy(req(p, "personal-dashboard-demo.vercel.app")).headers.get("x-middleware-next"), p).toBe("1");
  });
});

describe("proxy with the built-in login", () => {
  const env = { VERCEL: "1", DASHBOARD_PASSWORD: "correct horse", DASHBOARD_SESSION_SECRET: "s".repeat(40) };

  it("sends pages to /login and refuses API routes, but keeps MCP and login open", async () => {
    const proxy = await loadProxy(env);
    const page = proxy(req("/settings", "dash.example.com"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://dash.example.com/login?next=%2Fsettings");
    expect(proxy(req("/api/tasks/meta", "dash.example.com")).status).toBe(401);
    for (const p of ["/login", "/api/mcp"]) expect(proxy(req(p, "dash.example.com")).headers.get("x-middleware-next"), p).toBe("1");
  });

  it("fails closed when misconfigured", async () => {
    const proxy = await loadProxy({ VERCEL: "1", DASHBOARD_PASSWORD: "correct horse" });
    expect(proxy(req("/", "dash.example.com")).status).toBe(503);
  });
});
