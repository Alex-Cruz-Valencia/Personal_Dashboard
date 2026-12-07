import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  authServerMetadata,
  clientCredentials,
  clientOk,
  cleanOrigin,
  hashSecret,
  isPending,
  mcpOnlyPath,
  newSecret,
  oauthSettings,
  parseAuthorize,
  pkceMatches,
  protectedResourceMetadata,
} from "./oauth";

const secret = "x".repeat(40);
const s = oauthSettings({ clientId: "claude-chat-1", clientSecret: secret, publicUrl: "https://mcp.example.app/", approveUrl: "https://me.example.app" })!;
const verifier = "v".repeat(50);
const challenge = createHash("sha256").update(verifier).digest("base64url");

const authorize = (over: Record<string, string | null> = {}) => {
  const base: Record<string, string | null> = {
    response_type: "code",
    client_id: "claude-chat-1",
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "abc",
    ...over,
  };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(base)) if (v !== null) p.set(k, v);
  return parseAuthorize(p, s, 1000);
};

describe("oauthSettings", () => {
  it("needs all four, a long secret, and https origins", () => {
    expect(s).toEqual({ clientId: "claude-chat-1", clientSecret: secret, issuer: "https://mcp.example.app", approveOrigin: "https://me.example.app" });
    expect(oauthSettings({ clientId: "claude-chat-1", clientSecret: "short", publicUrl: "https://a.app" })).toBeNull();
    expect(oauthSettings({ clientId: "claude-chat-1", clientSecret: secret, publicUrl: "http://a.app" })).toBeNull();
    expect(oauthSettings({ clientId: "bad id!", clientSecret: secret, publicUrl: "https://a.app" })).toBeNull();
    expect(oauthSettings({ clientId: "claude-chat-1", clientSecret: secret, publicUrl: "http://localhost:3011" })?.approveOrigin).toBe("http://localhost:3011");
    expect(cleanOrigin("https://a.app/path?x=1")).toBe("https://a.app");
  });
});

describe("metadata", () => {
  it("points Claude at this issuer and only the code flow with S256", () => {
    expect(protectedResourceMetadata(s)).toMatchObject({ resource: "https://mcp.example.app/api/mcp", authorization_servers: ["https://mcp.example.app"] });
    const m = authServerMetadata(s);
    expect(m.token_endpoint).toBe("https://mcp.example.app/api/mcp/oauth/token");
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m).not.toHaveProperty("registration_endpoint");
  });
});

describe("parseAuthorize", () => {
  it("accepts Claude's request", () => {
    expect(authorize()).toEqual({ ok: true, pending: { redirectUri: "https://claude.ai/api/mcp/auth_callback", codeChallenge: challenge, state: "abc", createdAt: 1000 } });
    expect(authorize({ redirect_uri: "https://claude.com/api/mcp/auth_callback", resource: "https://mcp.example.app/api/mcp" }).ok).toBe(true);
  });
  it("never redirects to an unknown client or address", () => {
    expect(authorize({ client_id: "someone-else" })).toEqual({ ok: false, show: "Unknown client." });
    expect(authorize({ redirect_uri: "https://evil.example/cb" })).toMatchObject({ ok: false, show: expect.any(String) });
    expect(authorize({ redirect_uri: "https://claude.ai/api/mcp/auth_callback?x=1" })).toMatchObject({ show: expect.any(String) });
  });
  it("sends other mistakes back to Claude with the state", () => {
    const r = authorize({ code_challenge_method: "plain" });
    expect(r).toMatchObject({ ok: false });
    const url = new URL((r as { redirect: string }).redirect);
    expect(url.origin + url.pathname).toBe("https://claude.ai/api/mcp/auth_callback");
    expect(url.searchParams.get("error")).toBe("invalid_request");
    expect(url.searchParams.get("state")).toBe("abc");
    expect(authorize({ code_challenge: null })).toMatchObject({ redirect: expect.stringContaining("invalid_request") });
    expect(authorize({ response_type: "token" })).toMatchObject({ redirect: expect.stringContaining("unsupported_response_type") });
    expect(authorize({ resource: "https://other.example/api/mcp" })).toMatchObject({ redirect: expect.stringContaining("invalid_target") });
  });
});

describe("pkceMatches", () => {
  it("checks the verifier against the S256 challenge", () => {
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches("w".repeat(50), challenge)).toBe(false);
    expect(pkceMatches("short", challenge)).toBe(false);
  });
});

describe("client credentials", () => {
  it("reads Basic and form posts, and compares the secret", () => {
    const basic = `Basic ${Buffer.from(`claude-chat-1:${secret}`).toString("base64")}`;
    expect(clientOk(clientCredentials(basic, new URLSearchParams()), s)).toBe(true);
    expect(clientOk(clientCredentials(null, new URLSearchParams({ client_id: "claude-chat-1", client_secret: secret })), s)).toBe(true);
    expect(clientOk(clientCredentials(null, new URLSearchParams({ client_id: "claude-chat-1", client_secret: "nope" })), s)).toBe(false);
    expect(clientOk(clientCredentials(null, new URLSearchParams({ client_id: "claude-chat-1" })), s)).toBe(false);
  });
});

describe("secrets", () => {
  it("are long, random and stored only as hashes", () => {
    const a = newSecret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(newSecret());
    expect(hashSecret(a)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("only trusts a stored request that returns to Claude", () => {
    expect(isPending({ redirectUri: "https://claude.ai/api/mcp/auth_callback", codeChallenge: challenge, state: null, createdAt: 1 })).toBe(true);
    expect(isPending({ redirectUri: "https://evil.example/cb", codeChallenge: challenge, state: null, createdAt: 1 })).toBe(false);
  });
});

describe("mcpOnlyPath", () => {
  it("lets the MCP deployment answer only the MCP and its sign-in", () => {
    for (const p of ["/api/mcp", "/api/mcp/oauth/authorize", "/api/mcp/oauth/token", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp", "/.well-known/oauth-authorization-server"])
      expect(mcpOnlyPath(p)).toBe(true);
    for (const p of ["/", "/health", "/api/tasks", "/api/mcp/oauth/consent", "/api/mcp/oauth/revoke", "/mcp/approve", "/api/auth/google", "/.well-known/oauth-protected-resourcex"])
      expect(mcpOnlyPath(p)).toBe(false);
  });
});
