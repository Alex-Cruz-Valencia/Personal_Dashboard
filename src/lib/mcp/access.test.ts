import { describe, expect, it } from "vitest";
import { mcpAccess } from "./access";

const local = { token: "s3cret-token", remote: false, onVercel: false };
const h = (init: Record<string, string>) => new Headers({ host: "localhost:3000", ...init });

describe("mcpAccess", () => {
  it("lets a client with the right token in", () => {
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token" }), local)).toEqual({ ok: true, via: "token" });
  });

  it("refuses a missing or wrong token", () => {
    expect(mcpAccess(h({}), local)).toMatchObject({ ok: false, status: 401 });
    expect(mcpAccess(h({ authorization: "Bearer nope" }), local)).toMatchObject({ ok: false, status: 401 });
    expect(mcpAccess(h({ authorization: "s3cret-token" }), local)).toMatchObject({ ok: false, status: 401 });
  });

  it("doesn't exist without a token", () => {
    expect(mcpAccess(h({ authorization: "Bearer " }), { ...local, token: undefined })).toMatchObject({ ok: false, status: 404 });
  });

  it("stays off on Vercel unless remote use is turned on", () => {
    const auth = h({ authorization: "Bearer s3cret-token" });
    expect(mcpAccess(auth, { ...local, onVercel: true })).toMatchObject({ ok: false, status: 404 });
    expect(mcpAccess(auth, { ...local, onVercel: true, remote: true })).toEqual({ ok: true, via: "token" });
  });

  it("refuses a web page from another site, even with the token", () => {
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "https://evil.example" }), local)).toMatchObject({ ok: false, status: 403 });
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "null" }), local)).toMatchObject({ ok: false, status: 403 });
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "http://localhost:3000" }), local)).toEqual({ ok: true, via: "token" });
  });

  it("hands other bearers to the sign-in check only when Claude chat's sign-in is on", () => {
    const chat = { token: undefined, oauth: true, remote: true, onVercel: true };
    expect(mcpAccess(h({ authorization: "Bearer abc" }), chat)).toEqual({ ok: "check", bearer: "abc" });
    expect(mcpAccess(h({}), chat)).toMatchObject({ ok: false, status: 401 });
    expect(mcpAccess(h({ authorization: "Bearer abc" }), { ...chat, remote: false })).toMatchObject({ ok: false, status: 404 });
    expect(mcpAccess(h({ authorization: "Bearer abc" }), { ...chat, oauth: false })).toMatchObject({ ok: false, status: 404 });
    expect(mcpAccess(h({ authorization: "Bearer abc", origin: "https://evil.example" }), chat)).toMatchObject({ ok: false, status: 403 });
  });

  it("lets the read-only token in as a reader, separate from the main token", () => {
    const both = { ...local, readToken: "read-only-token" };
    expect(mcpAccess(h({ authorization: "Bearer read-only-token" }), both)).toEqual({ ok: true, via: "read" });
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token" }), both)).toEqual({ ok: true, via: "token" });
    expect(mcpAccess(h({ authorization: "Bearer other" }), both)).toMatchObject({ ok: false, status: 401 });
  });

  it("opens with only a read token, and keeps its fail-closed rules", () => {
    const readOnly = { token: undefined, readToken: "r", remote: false, onVercel: false };
    expect(mcpAccess(h({ authorization: "Bearer r" }), readOnly)).toEqual({ ok: true, via: "read" });
    expect(mcpAccess(h({ authorization: "Bearer r" }), { ...readOnly, onVercel: true })).toMatchObject({ ok: false, status: 404 });
    expect(mcpAccess(h({ authorization: "Bearer r", origin: "https://evil.example" }), readOnly)).toMatchObject({ ok: false, status: 403 });
  });

  it("reads only when both tokens are set to the same value", () => {
    expect(mcpAccess(h({ authorization: "Bearer same" }), { ...local, token: "same", readToken: "same" })).toEqual({ ok: true, via: "read" });
  });
});
