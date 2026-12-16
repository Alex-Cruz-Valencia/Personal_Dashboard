import { describe, expect, it } from "vitest";
import {
  cleanLater,
  isReturned,
  isSnoozed,
  laterToast,
  laterUntil,
  MAX_SNOOZES,
  nextReturn,
  offeredPresets,
  RETURN_KEEP_MS,
  returnWhen,
  validLaterKey,
  validUntil,
} from "./later";

const NY = "America/New_York";
const iso = (ms: number) => new Date(ms).toISOString();
// Wednesday 2026-12-16, 9:30am in New York (UTC-5).
const WED_930 = Date.parse("2026-12-16T14:30:00Z");

describe("laterUntil", () => {
  it("tomorrow morning is tomorrow at the day's start, in the dashboard's zone", () => {
    expect(iso(laterUntil("morning", WED_930, NY, 7))).toBe("2026-12-17T12:00:00.000Z");
    expect(iso(laterUntil("morning", WED_930, NY, 6.5))).toBe("2026-12-17T11:30:00.000Z");
  });

  it("this afternoon and tonight land today, or tomorrow once passed", () => {
    expect(iso(laterUntil("afternoon", WED_930, NY, 7))).toBe("2026-12-16T18:00:00.000Z");
    expect(iso(laterUntil("tonight", WED_930, NY, 7))).toBe("2026-12-17T00:00:00.000Z");
    const late = Date.parse("2026-12-17T01:00:00Z"); // 8pm Wednesday
    expect(iso(laterUntil("tonight", late, NY, 7))).toBe("2026-12-18T00:00:00.000Z");
  });

  it("next week is next Monday at the day's start", () => {
    expect(iso(laterUntil("nextweek", WED_930, NY, 7))).toBe("2026-12-21T12:00:00.000Z");
    const monday = Date.parse("2026-12-21T15:00:00Z");
    expect(iso(laterUntil("nextweek", monday, NY, 7))).toBe("2026-12-28T12:00:00.000Z");
    const sunday = Date.parse("2026-12-20T15:00:00Z");
    expect(iso(laterUntil("nextweek", sunday, NY, 7))).toBe("2026-12-21T12:00:00.000Z");
  });

  it("uses the local date, not UTC's, late in the evening", () => {
    // 11pm Wednesday in New York is already Thursday in UTC.
    const lateWed = Date.parse("2026-12-17T04:00:00Z");
    expect(iso(laterUntil("morning", lateWed, NY, 7))).toBe("2026-12-17T12:00:00.000Z");
  });

  it("crosses a month end and a DST change", () => {
    const dec31 = Date.parse("2026-12-31T15:00:00Z");
    expect(iso(laterUntil("morning", dec31, NY, 7))).toBe("2027-01-01T12:00:00.000Z");
    // Saturday 2027-03-13; DST starts Sunday the 14th, so Monday 7am is UTC-4.
    const beforeDst = Date.parse("2027-03-13T15:00:00Z");
    expect(iso(laterUntil("nextweek", beforeDst, NY, 7))).toBe("2027-03-15T11:00:00.000Z");
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(iso(laterUntil("morning", WED_930, "Not/AZone", 7))).toBe("2026-12-17T07:00:00.000Z");
  });
});

describe("offeredPresets", () => {
  it("drops this afternoon after noon and tonight after 5pm", () => {
    expect(offeredPresets(WED_930, NY)).toEqual(["afternoon", "tonight", "morning", "nextweek"]);
    expect(offeredPresets(Date.parse("2026-12-16T18:00:00Z"), NY)).toEqual(["tonight", "morning", "nextweek"]);
    expect(offeredPresets(Date.parse("2026-12-16T23:00:00Z"), NY)).toEqual(["morning", "nextweek"]);
  });
});

describe("returnWhen and the toast", () => {
  it("says the real return time", () => {
    expect(returnWhen(laterUntil("morning", WED_930, NY, 7), WED_930, NY)).toBe("tomorrow at 7:00am");
    expect(returnWhen(laterUntil("afternoon", WED_930, NY, 7), WED_930, NY)).toBe("this afternoon at 1:00pm");
    expect(returnWhen(laterUntil("tonight", WED_930, NY, 7), WED_930, NY)).toBe("tonight at 7:00pm");
    expect(returnWhen(laterUntil("nextweek", WED_930, NY, 7), WED_930, NY)).toBe("Monday at 7:00am");
    expect(returnWhen(laterUntil("nextweek", Date.parse("2026-12-21T15:00:00Z"), NY, 7), Date.parse("2026-12-21T15:00:00Z"), NY)).toBe(
      "Mon Dec 28 at 7:00am",
    );
    expect(returnWhen(laterUntil("tonight", WED_930, NY, 7), WED_930, NY, true)).toBe("tonight at 19:00");
  });

  it("puts it in a toast with the sender", () => {
    expect(laterToast("Sam Lee", laterUntil("morning", WED_930, NY, 7), WED_930, NY)).toBe("Back tomorrow at 7:00am: Sam Lee");
  });
});

describe("snooze state", () => {
  const now = WED_930;
  const map = { a: now + 60_000, b: now - 60_000, c: now - RETURN_KEEP_MS - 1 };

  it("is snoozed while the time is ahead, returned once it's passed", () => {
    expect(isSnoozed(map, "a", now)).toBe(true);
    expect(isReturned(map, "a", now)).toBe(false);
    expect(isSnoozed(map, "b", now)).toBe(false);
    expect(isReturned(map, "b", now)).toBe(true);
    expect(isReturned(map, "c", now)).toBe(false);
    expect(isReturned(map, "missing", now)).toBe(false);
  });

  it("finds the next return", () => {
    expect(nextReturn(map, now)).toBe(now + 60_000);
    expect(nextReturn({}, now)).toBeNull();
  });
});

describe("validation", () => {
  it("accepts hide ids and refuses anything that could carry text", () => {
    expect(validLaterKey("18c2f0a9b3d4e5f6")).toBe(true);
    expect(validLaterKey("slack:C024BE91L:1702301234.000200")).toBe(true);
    expect(validLaterKey("work:abc-123_x")).toBe(true);
    expect(validLaterKey("hello there")).toBe(false);
    expect(validLaterKey("<script>")).toBe(false);
    expect(validLaterKey("")).toBe(false);
    expect(validLaterKey("x".repeat(161))).toBe(false);
    expect(validLaterKey(42)).toBe(false);
  });

  it("takes return times ahead and within nine days", () => {
    expect(validUntil(WED_930 + 3_600_000, WED_930)).toBe(WED_930 + 3_600_000);
    expect(validUntil(WED_930 - 1, WED_930)).toBeNull();
    expect(validUntil(WED_930 + 10 * 86_400_000, WED_930)).toBeNull();
    expect(validUntil("soon", WED_930)).toBeNull();
  });

  it("cleans a stored map", () => {
    const now = WED_930;
    expect(
      cleanLater({ ok: now + 1000, old: now - RETURN_KEEP_MS - 1, far: now + 30 * 86_400_000, "bad key": now + 1, str: String(now + 5) }, now),
    ).toEqual({ ok: now + 1000, str: now + 5 });
    expect(cleanLater(null, now)).toEqual({});
    expect(cleanLater([1, 2], now)).toEqual({});
    const many = Object.fromEntries(Array.from({ length: MAX_SNOOZES + 5 }, (_, i) => [`k${i}`, now + i]));
    expect(Object.keys(cleanLater(many, now))).toHaveLength(MAX_SNOOZES);
  });
});
