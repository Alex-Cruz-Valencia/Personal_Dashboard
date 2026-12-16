import { describe, expect, it } from "vitest";
import { blockedText, classifyProbe, combine, isHosted, mayConnect, PROBE_MARKER, PROBE_PATH, probeUrls, protectionWithoutProbe } from "./protection";

const URL_A = `https://me.vercel.app${PROBE_PATH}`;

describe("isHosted", () => {
  it("is hosted on Vercel or a non-local Host", () => {
    expect(isHosted(true, "localhost:3000")).toBe(true);
    expect(isHosted(false, "dash.example.com")).toBe(true);
    expect(isHosted(false, "localhost:3000")).toBe(false);
  });
});

describe("probeUrls", () => {
  it("checks production and this address once each", () => {
    expect(probeUrls({ productionHost: "me.vercel.app", host: "dash.example.com", proto: "https" })).toEqual([
      URL_A,
      `https://dash.example.com${PROBE_PATH}`,
    ]);
    expect(probeUrls({ productionHost: "me.vercel.app", host: "ME.vercel.app", proto: "https" })).toEqual([URL_A]);
  });

  it("drops anything that isn't a host name", () => {
    expect(probeUrls({ productionHost: "evil.test/x?", host: "a b", proto: "https" })).toEqual([]);
    expect(probeUrls({ host: "10.0.0.5:3000", proto: "http" })).toEqual([`http://10.0.0.5:3000${PROBE_PATH}`]);
  });
});

describe("classifyProbe", () => {
  it("is open when the dashboard itself answers", () => {
    expect(classifyProbe(URL_A, { status: 200, location: null, body: JSON.stringify({ status: PROBE_MARKER }) }).result).toBe("open");
  });

  it("is protected behind Vercel's 401 or a redirect to a sign-in", () => {
    expect(classifyProbe(URL_A, { status: 401, location: null, body: "" }).result).toBe("protected");
    expect(classifyProbe(URL_A, { status: 302, location: "https://vercel.com/sso-api?url=x", body: "" }).result).toBe("protected");
    expect(classifyProbe(URL_A, { status: 307, location: "/login?next=%2F", body: "" }).result).toBe("protected");
  });

  it("never calls an unclear answer safe", () => {
    expect(classifyProbe(URL_A, { status: 200, location: null, body: "<html>hello</html>" }).result).toBe("unknown");
    expect(classifyProbe(URL_A, { status: 500, location: null, body: "" }).result).toBe("unknown");
    expect(classifyProbe(URL_A, { status: 308, location: URL_A, body: "" }).result).toBe("unknown");
    expect(classifyProbe(URL_A, { status: 302, location: null, body: "" }).result).toBe("unknown");
  });
});

describe("combine", () => {
  const p = (result: "open" | "protected" | "unknown", url = URL_A) => ({ result, url, why: "x" });
  it("blocks on any open address", () => {
    expect(combine([p("protected"), p("open", `https://dash.example.com${PROBE_PATH}`)])).toEqual({ state: "open", url: "https://dash.example.com" });
  });
  it("is unknown when any answer is unclear or there's nothing to check", () => {
    expect(combine([p("protected"), p("unknown")]).state).toBe("unknown");
    expect(combine([]).state).toBe("unknown");
  });
  it("is protected only when every address is", () => {
    expect(combine([p("protected")])).toEqual({ state: "protected", urls: ["https://me.vercel.app"] });
  });
});

describe("decision", () => {
  it("needs no probe locally, behind the built-in login, or with the override", () => {
    expect(protectionWithoutProbe({ hosted: false, allowPublic: false, login: "off" })).toEqual({ state: "local" });
    expect(protectionWithoutProbe({ hosted: true, allowPublic: false, login: "password" })).toEqual({ state: "login", how: "password" });
    expect(protectionWithoutProbe({ hosted: true, allowPublic: true, login: "off" })).toEqual({ state: "override" });
    expect(protectionWithoutProbe({ hosted: true, allowPublic: false, login: "off" })).toBeNull();
    expect(protectionWithoutProbe({ hosted: true, allowPublic: false, login: "broken" })).toBeNull();
  });

  it("lets Google connect only when protected or knowingly overridden", () => {
    expect(mayConnect({ state: "protected", urls: [] })).toBe(true);
    expect(mayConnect({ state: "override" })).toBe(true);
    expect(mayConnect({ state: "open", url: "x" })).toBe(false);
    expect(mayConnect({ state: "unknown", why: "x" })).toBe(false);
    expect(blockedText({ state: "open", url: "https://x" })).toContain("Anyone with your address");
    expect(blockedText({ state: "unknown", why: "x" })).toContain("Couldn't verify");
    expect(blockedText({ state: "protected", urls: [] })).toBeNull();
  });
});
