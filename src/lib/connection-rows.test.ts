import { describe, expect, it } from "vitest";
import { buildRows, envTemplate, googleAccount, mergeRecord, parseTestRequest, recordsFromLoad, rowsIn, SOURCE_IDS, testable, SOURCES, type RowsInput, type SourceId } from "./connection-rows";

const NOW = Date.UTC(2026, 11, 11, 15);
const all = (v: boolean) => Object.fromEntries(SOURCE_IDS.map((id) => [id, v])) as Record<SourceId, boolean>;
const input = (patch: Partial<RowsInput> = {}): RowsInput => ({ configured: all(true), off: [], records: {}, googleSignedIn: true, fatsecretSignedIn: true, demo: false, now: NOW, ...patch });
const row = (rows: ReturnType<typeof buildRows>, id: SourceId) => rows.find((r) => r.id === id)!;

describe("connection rows", () => {
  it("has a row for every source, Hevy, FatSecret and Notion included", () => {
    const ids = buildRows(input()).map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["hevy", "fatsecret", "notion", "calendar", "todoist", "slack"]));
    expect(ids.length).toBe(SOURCE_IDS.length);
  });

  it("not set up shows how, by variable name only", () => {
    const rows = buildRows(input({ configured: { ...all(true), hevy: false } }));
    expect(row(rows, "hevy")).toMatchObject({ state: "missing", setup: { kind: "env", vars: ["HEVY_API_KEY"] } });
    expect(envTemplate(["HEVY_API_KEY", "DASHBOARD_WEATHER_ENABLED"])).toBe("HEVY_API_KEY=\nDASHBOARD_WEATHER_ENABLED=true");
  });

  it("demo mode shows nothing as connectable", () => {
    const rows = buildRows(input({ demo: true }));
    expect(rows.every((r) => r.state === "demo")).toBe(true);
    expect(googleAccount(rows, false, null)).toBe("unavailable");
  });

  it("an app set up without a signed-in account asks to connect", () => {
    const rows = buildRows(input({ googleSignedIn: false, fatsecretSignedIn: false }));
    expect(row(rows, "calendar").state).toBe("signin");
    expect(row(rows, "gmail").state).toBe("signin");
    expect(row(rows, "fatsecret").state).toBe("signin");
    expect(googleAccount(rows, true, false)).toBe("connect");
  });

  it("an unreadable sign-in store is a problem, not a quiet 'not connected'", () => {
    const rows = buildRows(input({ googleSignedIn: null }));
    expect(row(rows, "calendar").state).toBe("problem");
    expect(googleAccount(rows, true, null)).toBe("reconnect");
  });

  it("uses what the last load recorded, with when", () => {
    const records = recordsFromLoad(
      [
        { key: "todoist", state: "working", detail: "" },
        { key: "calendar", state: "problem", detail: "Today's events: Google's sign-in expired", fix: { text: "Reconnect Google.", href: "/api/auth/google" } },
        { key: "slack", state: "off", detail: "" },
      ],
      NOW - 4 * 60_000,
    );
    expect(records.slack).toBeUndefined();
    const rows = buildRows(input({ records }));
    expect(row(rows, "todoist")).toMatchObject({ state: "working", lastRead: "Read 4 min ago" });
    expect(row(rows, "calendar")).toMatchObject({ state: "problem", lastRead: "Checked 4 min ago" });
    expect(googleAccount(rows, true, true)).toBe("reconnect");
  });

  it("Hevy reports when it last synced, not when the page rendered", () => {
    const rows = buildRows(input({ records: { hevy: { at: NOW, ok: true, syncedAt: NOW - 2 * 3_600_000 } } }));
    expect(row(rows, "hevy").lastRead).toBe("Synced 2 h ago");
  });

  it("nothing recorded yet says so; on-demand sources are just ready", () => {
    const rows = buildRows(input());
    expect(row(rows, "todoist")).toMatchObject({ state: "ready", lastRead: null });
    expect(row(rows, "todoist").detail).toMatch(/My day/);
    expect(row(rows, "hevy").detail).toMatch(/Health/);
    expect(row(rows, "ai").detail).toMatch(/only when needed/);
    expect(row(rows, "notion").detail).toMatch(/only when needed/);
  });

  it("the browser switch only applies to sources it can turn off", () => {
    const rows = buildRows(input({ off: ["slack"] }));
    expect(row(rows, "slack").state).toBe("off");
    expect(SOURCES.hevy.switchable).toBe(false);
    expect(row(rows, "hevy").state).not.toBe("off");
  });

  it("groups keep every row", () => {
    const rows = buildRows(input());
    const grouped = (["google", "links", "tasks", "composio", "health", "other"] as const).flatMap((g) => rowsIn(rows, g));
    expect(grouped.length).toBe(rows.length);
    expect(rowsIn(rows, "google").map((r) => r.id)).toEqual(["calendar", "gmail"]);
    expect(rowsIn(rows, "links").map((r) => r.id)).toEqual(["ical"]);
  });

  it("a failure keeps when the source last worked", () => {
    const worked = mergeRecord(undefined, { at: NOW - 3_600_000, ok: true });
    expect(worked.lastOkAt).toBe(NOW - 3_600_000);
    const failed = mergeRecord(worked, { at: NOW - 60_000, ok: false, detail: "Todoist rejected the API token (401)" });
    expect(failed.lastOkAt).toBe(NOW - 3_600_000);
    expect(mergeRecord(failed, { at: NOW, ok: false }).lastOkAt).toBe(NOW - 3_600_000);
    expect(mergeRecord(undefined, { at: NOW, ok: false }).lastOkAt).toBeUndefined();
    const rows = buildRows(input({ records: { todoist: failed } }));
    expect(row(rows, "todoist").lastRead).toBe("Checked 1 min ago · last worked 1 h ago");
  });

  it("Test takes one known source id and runs only where something can be read", () => {
    expect(parseTestRequest({ id: "todoist" })).toBe("todoist");
    expect(parseTestRequest({ id: "../etc" })).toBeNull();
    expect(parseTestRequest({ id: 3 })).toBeNull();
    expect(parseTestRequest(null)).toBeNull();
    expect(testable({ state: "problem" })).toBe(true);
    expect(testable({ state: "missing" })).toBe(false);
    expect(testable({ state: "off" })).toBe(false);
    expect(testable({ state: "signin" })).toBe(false);
  });
});
