import { describe, expect, it } from "vitest";
import { mcpAccess } from "./access";

const local = { token: "s3cret-token", remote: false, onVercel: false };
const h = (init: Record<string, string>) => new Headers({ host: "localhost:3000", ...init });

describe("mcpAccess", () => {
  it("lets a client with the right token in", () => {
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token" }), local)).toEqual({ ok: true });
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
    expect(mcpAccess(auth, { ...local, onVercel: true, remote: true })).toEqual({ ok: true });
  });

  it("refuses a web page from another site, even with the token", () => {
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "https://evil.example" }), local)).toMatchObject({ ok: false, status: 403 });
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "null" }), local)).toMatchObject({ ok: false, status: 403 });
    expect(mcpAccess(h({ authorization: "Bearer s3cret-token", origin: "http://localhost:3000" }), local)).toEqual({ ok: true });
  });
});
