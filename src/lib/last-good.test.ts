import { describe, expect, it } from "vitest";
import { asOfText, LAST_GOOD_MAX_MS, LastGood, lastGoodScope, withLastGood } from "./last-good";

const T0 = Date.UTC(2026, 11, 16, 14, 12); // 9:12am in New York
const scope = lastGoodScope("2026-12-16", "America/New_York");

describe("LastGood", () => {
  it("keeps a live read and hands it back on a later failure", () => {
    const store = new LastGood();
    expect(withLastGood(store, "tasks", scope, { value: ["a"], live: true }, T0)).toBeNull();
    const kept = withLastGood(store, "tasks", scope, { value: ["sample"], live: false }, T0 + 60_000);
    expect(kept).toEqual({ value: ["a"], at: T0 });
  });

  it("has nothing to offer before any live read", () => {
    const store = new LastGood();
    expect(withLastGood(store, "calendar", scope, { value: [], live: false }, T0)).toBeNull();
  });

  it("replaces the kept copy with each newer live read", () => {
    const store = new LastGood();
    withLastGood(store, "tasks", scope, { value: 1, live: true }, T0);
    withLastGood(store, "tasks", scope, { value: 2, live: true }, T0 + 1000);
    expect(store.recall("tasks", scope, T0 + 2000)).toEqual({ value: 2, at: T0 + 1000 });
  });

  it("keeps slices apart", () => {
    const store = new LastGood();
    store.keep("tasks", scope, "tasks", T0);
    expect(store.recall("calendar", scope, T0)).toBeNull();
  });

  it("never shows another day's or another timezone's read", () => {
    const store = new LastGood();
    store.keep("calendar", scope, ["yesterday"], T0);
    expect(store.recall("calendar", lastGoodScope("2026-12-17", "America/New_York"), T0 + 1000)).toBeNull();
    expect(store.recall("calendar", lastGoodScope("2026-12-16", "Europe/Paris"), T0 + 1000)).toBeNull();
  });

  it("drops a copy once it's too old to help", () => {
    const store = new LastGood();
    store.keep("tasks", scope, "x", T0);
    expect(store.recall("tasks", scope, T0 + LAST_GOOD_MAX_MS)).not.toBeNull();
    expect(store.recall("tasks", scope, T0 + LAST_GOOD_MAX_MS + 1)).toBeNull();
    // Gone for good, not just hidden.
    expect(store.recall("tasks", scope, T0 + 1, Infinity)).toBeNull();
  });

  it("ignores a copy stamped in the future (clock moved back)", () => {
    const store = new LastGood();
    store.keep("tasks", scope, "x", T0 + 60_000);
    expect(store.recall("tasks", scope, T0)).toBeNull();
  });
});

describe("asOfText", () => {
  it("names the time in the viewer's timezone", () => {
    expect(asOfText(T0, "America/New_York", false)).toBe("As of 9:12am");
    expect(asOfText(T0, "America/New_York", true)).toBe("As of 09:12");
    expect(asOfText(T0, "Europe/Paris", true)).toBe("As of 15:12");
  });
});
