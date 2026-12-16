import { describe, expect, it } from "vitest";
import { backupFileName, buildBackup, checkLocal, describeLocal, mergedSettings, parseBackup, planImport, BACKUP_APP } from "./backup";

const now = Date.parse("2026-12-16T15:00:00Z");
const ctx = { now, todayIso: "2026-12-16" };
const later = now + 3_600_000;
const earlier = now - 3_600_000;

const journal = { days: { "2026-12-15": { energy: 4, soreness: "low", sleep: 7.5, steps: null, water: 1500, note: "" } } };

function roundTrip(settings: object, local: Record<string, string | null>) {
  const file = JSON.stringify(buildBackup({ settings, local, now: new Date(now) }));
  return parseBackup(file, ctx);
}

describe("buildBackup", () => {
  it("carries saved settings and known browser keys only", () => {
    const b = buildBackup({
      settings: { theme: "dark", split: 60, bogus: "x" } as object,
      local: {
        dashboard_hidden_banners: JSON.stringify({ a: later }),
        dashboard_alerts: "on",
        dashboard_alerted: JSON.stringify(["x"]),
        gdash_loc_sent: "{}",
        dashboard_focus: "{not json",
      },
      now: new Date(now),
    });
    expect(b.app).toBe(BACKUP_APP);
    expect(b.settings).toEqual({ theme: "dark", split: 60 });
    expect(b.local).toEqual({ dashboard_hidden_banners: { a: later }, dashboard_alerts: "on" });
  });

  it("names the file by day", () => {
    expect(backupFileName(new Date(now))).toBe("dashboard-settings-2026-12-16.json");
  });
});

describe("parseBackup", () => {
  it("round-trips settings and local state", () => {
    const r = roundTrip({ theme: "light", density: "focused" }, { dashboard_snoozed: JSON.stringify({ m1: later }), dashboard_messages_open: "1" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.settings).toEqual({ theme: "light", density: "focused" });
    expect(r.backup.local).toEqual({ dashboard_snoozed: JSON.stringify({ m1: later }), dashboard_messages_open: "1" });
    expect(r.backup.skipped).toEqual([]);
  });

  it("refuses files that aren't an export", () => {
    expect(parseBackup("nope", ctx)).toMatchObject({ ok: false });
    expect(parseBackup(JSON.stringify({ app: "other" }), ctx)).toMatchObject({ ok: false });
    expect(parseBackup(JSON.stringify({ app: BACKUP_APP, version: 9 }), ctx)).toMatchObject({ ok: false, error: expect.stringContaining("newer") });
    expect(parseBackup("x".repeat(1_000_001), ctx)).toMatchObject({ ok: false });
  });

  it("drops bad settings and bad parts, and says so", () => {
    const file = JSON.stringify({
      app: BACKUP_APP,
      version: 1,
      settings: { theme: "purple", look: "cards", token: "secret" },
      local: { dashboard_alerts: "maybe", dashboard_review_later: "2026-12-16:night", dashboard_keys: "x", [`dashboard_health_v1`]: "[]" },
    });
    const r = parseBackup(file, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.settings).toEqual({ look: "cards" });
    expect(r.backup.local).toEqual({ dashboard_review_later: "2026-12-16:night" });
    expect(r.backup.skipped).toEqual(["2 settings this version doesn't know", "Health goals and check-ins", "Event alerts", "1 unknown browser key"]);
  });
});

describe("checkLocal", () => {
  it("keeps only a well-formed weekly review slot", () => {
    expect(checkLocal("weekly-review", "2026-12-14:week", ctx)).toBe("2026-12-14:week");
    expect(checkLocal("weekly-review", "2026-12-14:night", ctx)).toBeNull();
    expect(checkLocal("weekly-review", 3, ctx)).toBeNull();
  });

  it("drops expired and malformed entries from until-maps", () => {
    expect(checkLocal("until-map", { a: later, b: earlier, c: "x" }, ctx)).toBe(JSON.stringify({ a: later }));
    expect(checkLocal("until-map", [1], ctx)).toBeNull();
  });

  it("reads health through the journal parser and refuses a non-journal", () => {
    const out = checkLocal("health", journal, ctx);
    expect(out).not.toBeNull();
    expect(JSON.parse(out!).days["2026-12-15"]).toBeTruthy();
    expect(checkLocal("health", { goals: {} }, ctx)).toBeNull();
  });

  it("keeps only future Clarify days", () => {
    expect(checkLocal("clarify-later", { a: "2026-12-17", b: "2026-12-01" }, ctx)).toBe(JSON.stringify({ a: "2026-12-17" }));
  });

  it("checks the focus session's shape", () => {
    const s = { name: "Write", durationMs: 1500000, startHour: 9, endsAt: null, remainingMs: 100, extra: 1 };
    expect(JSON.parse(checkLocal("focus", s, ctx)!)).toEqual({ name: "Write", durationMs: 1500000, startHour: 9, endsAt: null, remainingMs: 100 });
    expect(checkLocal("focus", { ...s, durationMs: "x" }, ctx)).toBeNull();
  });

  it("accepts only the known plain values", () => {
    expect(checkLocal("on-off", "off", ctx)).toBe("off");
    expect(checkLocal("open", "2", ctx)).toBeNull();
    expect(checkLocal("review-later", "tomorrow", ctx)).toBeNull();
  });
});

describe("planImport", () => {
  it("lists only what differs, in words, never contents", () => {
    const r = parseBackup(
      JSON.stringify({ app: BACKUP_APP, version: 1, settings: { theme: "timed", density: "comfortable", split: 50 }, local: { dashboard_hidden_banners: { "Team offsite": later }, dashboard_alerts: "on" } }),
      ctx,
    );
    if (!r.ok) throw new Error("bad");
    const changes = planImport({ settings: { density: "comfortable" }, local: { dashboard_alerts: "on" } }, r.backup);
    expect(changes).toEqual([
      { id: "theme", label: "Theme", from: "Default", to: "Daylight" },
      { id: "split", label: "Calendar width", from: "Default", to: "50%" },
      { id: "dashboard_hidden_banners", label: "Hidden all-day banners", from: "Nothing", to: "1 item" },
    ]);
    expect(JSON.stringify(changes)).not.toContain("offsite");
  });

  it("merges settings without dropping what the file leaves out", () => {
    expect(mergedSettings({ theme: "dark", look: "cards" }, { exportedAt: null, settings: { theme: "light" }, local: {}, skipped: [] })).toEqual({ theme: "light", look: "cards" });
  });

  it("describes health by its number of check-ins", () => {
    expect(describeLocal("health", JSON.stringify(journal))).toBe("1 check-in");
  });
});
