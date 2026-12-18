import { describe, expect, it } from "vitest";
import {
  applyWrites,
  cleanShared,
  entryKey,
  hashKey,
  overlay,
  parseWrites,
  tidyLocal,
  TOMBSTONE_MS,
  validSharedId,
  validValue,
  valuesOf,
} from "./shared-state";

const NOW = Date.UTC(2026, 11, 17, 15);
const H = 3_600_000;

describe("validSharedId", () => {
  it("takes message, Slack and calendar ids and hashes", () => {
    expect(validSharedId("18c2f0a1b2")).toBe(true);
    expect(validSharedId("slack:C0123:1765.0001")).toBe(true);
    expect(validSharedId("primary%40group.calendar.google.com:abc_123")).toBe(true);
    expect(validSharedId(hashKey("Team offsite"))).toBe(true);
  });
  it("refuses anything that reads as text", () => {
    expect(validSharedId("Team offsite")).toBe(false);
    expect(validSharedId("")).toBe(false);
    expect(validSharedId("a".repeat(201))).toBe(false);
    expect(validSharedId(42)).toBe(false);
  });
});

describe("validValue", () => {
  it("bounds return times per namespace", () => {
    expect(validValue("snoozed", NOW + 30 * 24 * H, NOW)).toBe(NOW + 30 * 24 * H);
    expect(validValue("snoozed", NOW + 40 * 24 * H, NOW)).toBeUndefined();
    expect(validValue("upnext", NOW + 4 * 24 * H, NOW)).toBeUndefined();
    expect(validValue("snoozed", NOW - 1, NOW)).toBeUndefined();
    expect(validValue("snoozed", "soon", NOW)).toBeUndefined();
  });
  it("checks slot strings and always takes null", () => {
    expect(validValue("review", "2026-12-17:night", NOW)).toBe("2026-12-17:night");
    expect(validValue("review", "hello there", NOW)).toBeUndefined();
    expect(validValue("dayclosed", "2026-12-17", NOW)).toBe("2026-12-17");
    expect(validValue("clarify", "tomorrow", NOW)).toBeUndefined();
    expect(validValue("weekly", null, NOW)).toBeNull();
  });
});

describe("parseWrites", () => {
  it("takes a valid batch", () => {
    expect(parseWrites({ writes: [{ ns: "snoozed", id: "slack:C1:1.2", v: NOW + H }] }, NOW)).toEqual([{ ns: "snoozed", id: "slack:C1:1.2", v: NOW + H }]);
  });
  it("refuses the whole batch when one is wrong", () => {
    expect(parseWrites({ writes: [{ ns: "snoozed", id: "ok", v: NOW + H }, { ns: "nope", id: "x", v: null }] }, NOW)).toBeNull();
    expect(parseWrites({ writes: [] }, NOW)).toBeNull();
    expect(parseWrites({ writes: Array(51).fill({ ns: "snoozed", id: "a", v: null }) }, NOW)).toBeNull();
    expect(parseWrites(null, NOW)).toBeNull();
  });
});

describe("cleanShared", () => {
  it("drops expired, malformed and unknown entries, and reads Redis' JSON strings", () => {
    const raw = {
      [entryKey("snoozed", "a")]: { v: NOW + H, t: NOW - H },
      [entryKey("snoozed", "gone")]: { v: NOW - 1, t: NOW - 2 * H },
      [entryKey("review", "current")]: JSON.stringify({ v: "2026-12-17:morning", t: NOW - H }),
      [entryKey("review", "old")]: { v: "2026-12-10:morning", t: NOW - 4 * 24 * H },
      [entryKey("banners", "b")]: { v: null, t: NOW - TOMBSTONE_MS - 1 },
      "nope|x": { v: 1, t: NOW },
      [entryKey("snoozed", "bad")]: { v: "text", t: NOW },
    };
    expect(Object.keys(cleanShared(raw, NOW)).sort()).toEqual(["review|current", "snoozed|a"]);
    expect(cleanShared("not a map", NOW)).toEqual({});
  });
});

describe("applyWrites", () => {
  it("stamps with the server's time and the newest write wins", () => {
    const first = applyWrites({}, [{ ns: "snoozed", id: "a", v: NOW + H }], NOW);
    expect(first["snoozed|a"]).toEqual({ v: NOW + H, t: NOW });
    const undone = applyWrites(first, [{ ns: "snoozed", id: "a", v: null }], NOW + 5);
    expect(undone["snoozed|a"]).toEqual({ v: null, t: NOW + 5 });
  });
});

describe("overlay and tidyLocal", () => {
  const server = { "snoozed|a": { v: NOW + H, t: NOW - 10 } };
  it("goes by the server, with pending and local-only writes on top", () => {
    expect(overlay(server, {})).toEqual({ "snoozed|a": NOW + H });
    expect(overlay(server, { "snoozed|a": { v: null, at: NOW } })).toEqual({ "snoozed|a": null });
    expect(overlay(server, { "snoozed|b": { v: NOW + 2 * H, at: NOW, localOnly: true } })["snoozed|b"]).toBe(NOW + 2 * H);
  });
  it("lets a newer server write override an acknowledged one", () => {
    expect(overlay(server, { "snoozed|a": { v: null, at: NOW - 100, sent: NOW - 20 } })["snoozed|a"]).toBe(NOW + H);
    expect(overlay(server, { "snoozed|a": { v: null, at: NOW, sent: NOW } })["snoozed|a"]).toBeNull();
  });
  it("forgets acknowledged writes once a snapshot has them, keeps pending ones", () => {
    const local = {
      "snoozed|a": { v: NOW + H, at: NOW - 20, sent: NOW - 10 },
      "snoozed|p": { v: NOW + H, at: NOW },
      "snoozed|x": { v: NOW - 1, at: NOW - 2 * H },
    };
    expect(Object.keys(tidyLocal(local, server, NOW))).toEqual(["snoozed|p"]);
  });
});

describe("valuesOf and hashKey", () => {
  it("lists one namespace without taken-back entries", () => {
    expect(valuesOf({ "snoozed|a": 5, "snoozed|b": null, "review|current": "x" }, "snoozed")).toEqual({ a: 5 });
  });
  it("hashes stably and differently", () => {
    expect(hashKey("Holiday")).toBe(hashKey("Holiday"));
    expect(hashKey("Holiday")).not.toBe(hashKey("Holiday "));
    expect(hashKey("Holiday")).toMatch(/^h:[0-9a-z]+$/);
  });
});
