import { describe, expect, it } from "vitest";
import { checkPassword, clientKey, gate, hashPassword, LoginLimiter, loginConfig, makeSession, safeNext, validSession, type LoginConfig } from "./login";

const SECRET = "s".repeat(40);
const on = (env: Record<string, string>) => {
  const cfg = loginConfig(env);
  if (cfg.mode !== "on") throw new Error(`expected on, got ${JSON.stringify(cfg)}`);
  return cfg;
};
const noMcp = (p: string) => p === "/api/mcp";
const NOW = 1_800_000_000_000;

describe("loginConfig", () => {
  it("is off with nothing set (the public demo)", () => {
    expect(loginConfig({})).toEqual({ mode: "off" });
  });

  it("fails closed on anything set but wrong", () => {
    const broken = (env: Record<string, string>) => loginConfig(env).mode;
    expect(broken({ DASHBOARD_PASSWORD: "short", DASHBOARD_SESSION_SECRET: SECRET })).toBe("broken");
    expect(broken({ DASHBOARD_PASSWORD: "long enough pw" })).toBe("broken"); // no secret
    expect(broken({ DASHBOARD_PASSWORD: "long enough pw", DASHBOARD_SESSION_SECRET: "too short" })).toBe("broken");
    expect(broken({ DASHBOARD_PASSWORD_HASH: "nonsense", DASHBOARD_SESSION_SECRET: SECRET })).toBe("broken");
    expect(broken({ DASHBOARD_PASSWORD: "long enough pw", DASHBOARD_PASSWORD_HASH: "x", DASHBOARD_SESSION_SECRET: SECRET })).toBe("broken");
    expect(broken({ DASHBOARD_TRUST_PROXY_HEADER: "bad header!" })).toBe("broken");
    for (const h of ["Host", "cookie", "X-Forwarded-For", "user-agent", "authorization", "sec-fetch-site", "x-vercel-id"]) {
      expect(broken({ DASHBOARD_TRUST_PROXY_HEADER: h })).toBe("broken");
    }
  });

  it("refuses a password in a NEXT_PUBLIC_ variable", () => {
    const cfg = loginConfig({ NEXT_PUBLIC_DASHBOARD_PASSWORD: "long enough pw" });
    expect(cfg.mode).toBe("broken");
  });

  it("takes a proxy header alone, lowercased", () => {
    const cfg = on({ DASHBOARD_TRUST_PROXY_HEADER: "Cf-Access-Authenticated-User-Email" });
    expect(cfg.header).toBe("cf-access-authenticated-user-email");
    expect(cfg.password).toBeNull();
  });
});

describe("passwords", () => {
  it("checks a plain password", async () => {
    const cfg = on({ DASHBOARD_PASSWORD: "correct horse", DASHBOARD_SESSION_SECRET: SECRET });
    expect(await checkPassword(cfg, "correct horse")).toBe(true);
    expect(await checkPassword(cfg, "correct hors")).toBe(false);
    expect(await checkPassword(cfg, "")).toBe(false);
    expect(await checkPassword(cfg, "x".repeat(2000))).toBe(false);
  });

  it("checks a hash from login:hash", async () => {
    const hash = await hashPassword("correct horse", Buffer.alloc(16, 7));
    expect(hash).toMatch(/^scrypt:16384:8:1:/);
    const cfg = on({ DASHBOARD_PASSWORD_HASH: hash, DASHBOARD_SESSION_SECRET: SECRET });
    expect(await checkPassword(cfg, "correct horse")).toBe(true);
    expect(await checkPassword(cfg, "wrong horse")).toBe(false);
  });
});

describe("sessions", () => {
  const cfg = on({ DASHBOARD_PASSWORD: "correct horse", DASHBOARD_SESSION_SECRET: SECRET });

  it("accepts its own cookie until it expires", () => {
    const s = makeSession(cfg, NOW);
    expect(validSession(cfg, s.value, NOW + 1000)).toBe(true);
    expect(validSession(cfg, s.value, NOW + s.maxAge * 1000 + 1)).toBe(false);
  });

  it("rejects a forged or edited cookie", () => {
    const s = makeSession(cfg, NOW);
    const [v, exp, sig] = s.value.split(".");
    expect(validSession(cfg, `${v}.${Number(exp) + 1000}.${sig}`, NOW)).toBe(false);
    expect(validSession(cfg, `${v}.${exp}.${"A".repeat(43)}`, NOW)).toBe(false);
    expect(validSession(cfg, "garbage", NOW)).toBe(false);
    expect(validSession(cfg, undefined, NOW)).toBe(false);
  });

  it("signs everyone out when the password changes", () => {
    const s = makeSession(cfg, NOW);
    const changed = on({ DASHBOARD_PASSWORD: "another horse", DASHBOARD_SESSION_SECRET: SECRET });
    expect(validSession(changed, s.value, NOW)).toBe(false);
  });
});

describe("gate", () => {
  const cfg = on({ DASHBOARD_PASSWORD: "correct horse", DASHBOARD_SESSION_SECRET: SECRET });
  const req = (pathname: string, extra: Partial<{ cookie: string; headerValue: string; search: string }> = {}) => ({
    pathname,
    search: extra.search ?? "",
    cookie: extra.cookie,
    headerValue: extra.headerValue ?? null,
  });

  it("lets everything through when off", () => {
    expect(gate({ mode: "off" }, req("/"), noMcp, NOW).kind).toBe("pass");
  });

  it("answers every request with 503 when broken", () => {
    const broken: LoginConfig = { mode: "broken", problem: "x" };
    expect(gate(broken, req("/login"), noMcp, NOW)).toMatchObject({ kind: "deny", status: 503 });
    expect(gate(broken, req("/api/mcp"), noMcp, NOW)).toMatchObject({ kind: "deny", status: 503 });
  });

  it("sends pages to the login and refuses API routes", () => {
    expect(gate(cfg, req("/settings", { search: "?from=health" }), noMcp, NOW)).toEqual({ kind: "login", to: "/login?next=%2Fsettings%3Ffrom%3Dhealth" });
    expect(gate(cfg, req("/api/tasks"), noMcp, NOW)).toMatchObject({ kind: "deny", status: 401 });
  });

  it("keeps the login page, its routes and the MCP open", () => {
    for (const p of ["/login", "/api/login", "/api/login/logout", "/api/mcp"]) expect(gate(cfg, req(p), noMcp, NOW).kind).toBe("pass");
  });

  it("passes a valid session", () => {
    expect(gate(cfg, req("/", { cookie: makeSession(cfg, NOW).value }), noMcp, NOW).kind).toBe("pass");
  });

  it("passes the proxy header only when one is configured", () => {
    expect(gate(cfg, req("/", { headerValue: "me@example.com" }), noMcp, NOW).kind).toBe("login");
    const proxy = on({ DASHBOARD_TRUST_PROXY_HEADER: "tailscale-user-login" });
    expect(gate(proxy, req("/", { headerValue: "me" }), noMcp, NOW).kind).toBe("pass");
    expect(gate(proxy, req("/", { headerValue: "  " }), noMcp, NOW)).toMatchObject({ kind: "deny", status: 401 });
  });
});

describe("safeNext", () => {
  it("keeps paths on this site only", () => {
    expect(safeNext("/settings/connections?x=1")).toBe("/settings/connections?x=1");
    for (const bad of ["//evil.test", "https://evil.test", "/\\evil.test", "evil", "/a\nb", "/login", "/api/login", 5]) expect(safeNext(bad)).toBe("/");
  });
});

describe("LoginLimiter", () => {
  it("allows five failures per address in 15 minutes", () => {
    const l = new LoginLimiter();
    for (let i = 0; i < 5; i++) {
      expect(l.blocked("a", NOW)).toBeNull();
      l.fail("a", NOW);
    }
    expect(l.blocked("a", NOW)).toBe(900);
    expect(l.blocked("b", NOW)).toBeNull();
    expect(l.blocked("a", NOW + 15 * 60_000)).toBeNull();
  });

  it("caps failures overall", () => {
    const l = new LoginLimiter(5, 3);
    ["a", "b", "c"].forEach((k) => l.fail(k, NOW));
    expect(l.blocked("d", NOW)).not.toBeNull();
  });

  it("clears an address on success", () => {
    const l = new LoginLimiter(2);
    l.fail("a", NOW);
    l.fail("a", NOW);
    l.clear("a");
    expect(l.blocked("a", NOW)).toBeNull();
  });
});

it("reads the client address from the host's header", () => {
  expect(clientKey(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
  expect(clientKey(new Headers())).toBe("unknown");
});
