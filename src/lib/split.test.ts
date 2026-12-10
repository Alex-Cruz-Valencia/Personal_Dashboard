import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";
import {
  DEFAULT_SPLIT,
  SPLIT_MAX,
  SPLIT_MIN,
  clampSplit,
  parseSplit,
  splitAt,
  splitColumns,
  splitForKey,
} from "./split";

describe("clampSplit", () => {
  it("rounds and holds the split inside the limits", () => {
    expect(clampSplit(50.4)).toBe(50);
    expect(clampSplit(10)).toBe(SPLIT_MIN);
    expect(clampSplit(99)).toBe(SPLIT_MAX);
    expect(clampSplit(NaN)).toBe(DEFAULT_SPLIT);
    expect(clampSplit(Infinity)).toBe(DEFAULT_SPLIT);
  });
});

describe("parseSplit", () => {
  it("reads numbers and numeric strings, clamping out-of-range ones", () => {
    expect(parseSplit("48", 60)).toBe(48);
    expect(parseSplit(["62", "40"], 60)).toBe(62);
    expect(parseSplit(90, 60)).toBe(SPLIT_MAX);
    expect(parseSplit("5", 60)).toBe(SPLIT_MIN);
  });

  it("keeps the fallback for anything missing or unreadable", () => {
    expect(parseSplit(undefined, 60)).toBe(60);
    expect(parseSplit("", 60)).toBe(60);
    expect(parseSplit("wide", 60)).toBe(60);
    expect(parseSplit({}, 60)).toBe(60);
  });
});

describe("splitAt", () => {
  it("puts the calendar's edge half a gap before the pointer", () => {
    // 1000px row with a 20px gap: 980px of cards; the pointer at the middle of the gap after 490px.
    expect(splitAt(500, 0, 1000, 20)).toBe(50);
    expect(splitAt(100 + 500, 100, 1000, 20)).toBe(50);
  });

  it("clamps drags past either limit", () => {
    expect(splitAt(0, 0, 1000, 20)).toBe(SPLIT_MIN);
    expect(splitAt(1000, 0, 1000, 20)).toBe(SPLIT_MAX);
  });

  it("falls back to the default on a row with no room", () => {
    expect(splitAt(10, 0, 10, 20)).toBe(DEFAULT_SPLIT);
  });
});

describe("splitForKey", () => {
  it("steps with arrows, more with Shift and Page keys", () => {
    expect(splitForKey(50, "ArrowLeft")).toBe(48);
    expect(splitForKey(50, "ArrowRight")).toBe(52);
    expect(splitForKey(50, "ArrowRight", true)).toBe(60);
    expect(splitForKey(50, "PageDown")).toBe(40);
  });

  it("jumps to the limits and resets", () => {
    expect(splitForKey(50, "Home")).toBe(SPLIT_MIN);
    expect(splitForKey(50, "End")).toBe(SPLIT_MAX);
    expect(splitForKey(40, "Enter")).toBe(DEFAULT_SPLIT);
    expect(splitForKey(SPLIT_MAX, "ArrowRight")).toBe(SPLIT_MAX);
  });

  it("ignores other keys", () => {
    expect(splitForKey(50, "a")).toBeNull();
    expect(splitForKey(50, "Tab")).toBeNull();
  });
});

describe("splitColumns", () => {
  it("gives the rest to the tasks", () => {
    expect(splitColumns(56)).toBe("minmax(0, 56fr) minmax(0, 44fr)");
    expect(splitColumns(99)).toBe(`minmax(0, ${SPLIT_MAX}fr) minmax(0, ${100 - SPLIT_MAX}fr)`);
  });
});

describe("split setting", () => {
  it("defaults to the 1.3 / 1 split", () => {
    expect(DEFAULT_SETTINGS.split).toBe(DEFAULT_SPLIT);
    expect(parseSettings({}).split).toBe(DEFAULT_SPLIT);
  });

  it("reads the cookie, clamped, and drops a non-number", () => {
    expect(readStoredSettings(JSON.stringify({ split: 45 })).split).toBe(45);
    expect(readStoredSettings(JSON.stringify({ split: 3 })).split).toBe(SPLIT_MIN);
    expect(readStoredSettings(JSON.stringify({ split: "45" })).split).toBeUndefined();
  });

  it("lets ?split= win over the stored value, and ignores a bad one", () => {
    expect(parseSettings({ split: "64" }, { split: 45 }).split).toBe(64);
    expect(parseSettings({ split: "x" }, { split: 45 }).split).toBe(45);
    expect(parseSettings({}, { split: 999 }).split).toBe(SPLIT_MAX);
  });
});
