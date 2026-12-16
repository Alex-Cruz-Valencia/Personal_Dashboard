import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

async function check(env: Record<string, string>, answer: (url: string) => Response, host = "personal-dashboard.vercel.app") {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const fetchMock = vi.fn(async (...args: [url: string, init?: RequestInit]) => answer(args[0]));
  vi.stubGlobal("fetch", fetchMock);
  const { checkProtection } = await import("./protection-check");
  const { mayConnect } = await import("./protection");
  const result = await checkProtection({ host, proto: "https" });
  return { result, may: mayConnect(result), fetchMock };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const VERCEL = { VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: "personal-dashboard.vercel.app" };

describe("checkProtection on a Vercel deployment with no new env vars", () => {
  it("lets Google connect behind Vercel Authentication's 401", async () => {
    const { result, may, fetchMock } = await check(VERCEL, () => new Response("Authentication Required", { status: 401 }));
    expect(result.state).toBe("protected");
    expect(may).toBe(true);
    // Cookie-less: the probe sends no cookie or credentials of the viewer.
    const init = fetchMock.mock.calls[0][1] ?? {};
    expect(new Headers(init.headers).get("cookie")).toBeNull();
    expect(init.redirect).toBe("manual");
  });

  it("lets Google connect behind Vercel's SSO redirect", async () => {
    const { may } = await check(VERCEL, () => new Response(null, { status: 307, headers: { location: "https://vercel.com/sso-api?url=x" } }));
    expect(may).toBe(true);
  });

  it("blocks an open production address", async () => {
    const { result, may } = await check(VERCEL, () => Response.json({ status: "morning-dashboard-unprotected" }));
    expect(result.state).toBe("open");
    expect(may).toBe(false);
  });

  it("never probes on localhost", async () => {
    const { result, fetchMock } = await check({}, () => new Response("x"), "localhost:3000");
    expect(result.state).toBe("local");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
