import { describe, expect, test } from "vitest";
import { checksFor, KEY_FIELDS, KEY_VARS, keysAvailability, keySources, parseKeyRequest, parseSecretsKey, validBaseUrl, varsOfCheck } from "./fields";

describe("parseKeyRequest", () => {
  test("accepts known variables, trimmed", () => {
    expect(parseKeyRequest({ set: { TODOIST_API_TOKEN: "  abcdef1234567890  " } })).toEqual({ ok: true, set: { TODOIST_API_TOKEN: "abcdef1234567890" }, remove: [] });
  });
  test("refuses unknown variables, so nothing else in the environment can be set", () => {
    expect(parseKeyRequest({ set: { GOOGLE_CLIENT_SECRET: "abcdefgh12" } }).ok).toBe(false);
    expect(parseKeyRequest({ set: { DASHBOARD_SECRETS_KEY: "abcdefgh12" } }).ok).toBe(false);
    expect(parseKeyRequest({ remove: ["UPSTASH_REDIS_REST_TOKEN"] }).ok).toBe(false);
  });
  test("checks each value's shape", () => {
    expect(parseKeyRequest({ set: { TODOIST_API_TOKEN: "has space in it" } }).ok).toBe(false);
    expect(parseKeyRequest({ set: { NOTION_INTRAY_SOURCE: "not-an-id" } }).ok).toBe(false);
    expect(parseKeyRequest({ set: { NOTION_INTRAY_SOURCE: "2a3b4c5d-1111-2222-3333-444455556666" } }).ok).toBe(true);
    expect(parseKeyRequest({ set: { COMPOSIO_SLACK_ACCOUNT: "slack_red-castle" } }).ok).toBe(true);
    expect(parseKeyRequest({ set: { LLM_BASE_URL: "http://evil.example/v1" } }).ok).toBe(false);
  });
  test("empty, mixed or malformed requests are refused", () => {
    expect(parseKeyRequest({}).ok).toBe(false);
    expect(parseKeyRequest({ set: { TODOIST_API_TOKEN: "" } }).ok).toBe(false);
    expect(parseKeyRequest({ set: { HEVY_API_KEY: "abcdefgh1234" }, remove: ["HEVY_API_KEY"] }).ok).toBe(false);
    expect(parseKeyRequest({ set: [] }).ok).toBe(false);
    expect(parseKeyRequest(null).ok).toBe(false);
  });
  test("removals dedupe", () => {
    expect(parseKeyRequest({ remove: ["HEVY_API_KEY", "HEVY_API_KEY"] })).toEqual({ ok: true, set: {}, remove: ["HEVY_API_KEY"] });
  });
});

test("validBaseUrl: https anywhere, http only to this machine, nothing hidden in it", () => {
  expect(validBaseUrl("https://chat.dartmouth.edu/api")).toBe(true);
  expect(validBaseUrl("http://localhost:11434/v1")).toBe(true);
  expect(validBaseUrl("http://192.168.1.4/v1")).toBe(false);
  expect(validBaseUrl("https://user:pw@host/v1")).toBe(false);
  expect(validBaseUrl("https://host/v1?x=1")).toBe(false);
  expect(validBaseUrl("ftp://host")).toBe(false);
});

test("checksFor runs each service once, and Composio has none", () => {
  expect(checksFor(["NOTION_TOKEN", "NOTION_INTRAY_SOURCE", "TODOIST_API_TOKEN"])).toEqual(["todoist", "notion"]);
  expect(checksFor(["COMPOSIO_API_KEY"])).toEqual([]);
  expect(varsOfCheck("ai")).toEqual(["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]);
});

test("every field's own label and shape are filled in", () => {
  for (const v of KEY_VARS) expect(KEY_FIELDS[v].label.length && KEY_FIELDS[v].shape.length).toBeTruthy();
});

test("parseSecretsKey takes 32 bytes as hex or base64, nothing shorter", () => {
  expect(parseSecretsKey("ab".repeat(32))?.length).toBe(32);
  expect(parseSecretsKey(Buffer.alloc(32, 7).toString("base64"))?.length).toBe(32);
  expect(parseSecretsKey(Buffer.alloc(32, 7).toString("base64url"))?.length).toBe(32);
  expect(parseSecretsKey("short")).toBeNull();
  expect(parseSecretsKey(undefined)).toBeNull();
  expect(parseSecretsKey(Buffer.alloc(16).toString("base64"))).toBeNull();
});

describe("keysAvailability fails closed", () => {
  const on = { secretsKey: true, onVercel: false, switchedOn: false, forceMock: false, storage: false };
  test("locally, a secrets key is enough", () => expect(keysAvailability(on).enabled).toBe(true));
  test("no secrets key, no forms", () => expect(keysAvailability({ ...on, secretsKey: false }).enabled).toBe(false));
  test("on Vercel it needs the switch and Redis (the public demo has neither)", () => {
    expect(keysAvailability({ ...on, onVercel: true }).enabled).toBe(false);
    expect(keysAvailability({ ...on, onVercel: true, switchedOn: true }).enabled).toBe(false);
    expect(keysAvailability({ ...on, onVercel: true, switchedOn: true, storage: true }).enabled).toBe(true);
  });
  test("held on sample data", () => expect(keysAvailability({ ...on, forceMock: true }).enabled).toBe(false));
});

test("keySources: the environment wins over a saved key", () => {
  const s = keySources((n) => n === "TODOIST_API_TOKEN", { TODOIST_API_TOKEN: { savedAt: 1 }, HEVY_API_KEY: { savedAt: 2 } });
  expect(s.TODOIST_API_TOKEN).toEqual({ from: "env" });
  expect(s.HEVY_API_KEY).toEqual({ from: "saved", savedAt: 2 });
  expect(s.NOTION_TOKEN).toEqual({ from: "none" });
});
