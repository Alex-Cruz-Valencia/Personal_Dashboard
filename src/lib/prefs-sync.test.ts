import { describe, expect, it } from "vitest";
import { cleanSharedPrefs, DEVICE_ONLY, mergeShared, parseStamps, resolvePrefs, SHARED_PREF_KEYS, stampChanges } from "./prefs-sync";

describe("which settings are shared", () => {
  it("leaves privacy and the column split on the device", () => {
    expect(DEVICE_ONLY).toEqual(["privacy", "split"]);
    expect(SHARED_PREF_KEYS).toContain("theme");
    expect(SHARED_PREF_KEYS).not.toContain("privacy");
    expect(SHARED_PREF_KEYS).not.toContain("split");
  });
});

describe("parseStamps", () => {
  it("keeps shared settings with sane times only", () => {
    expect(parseStamps('{"theme":5,"privacy":9,"look":-1,"bogus":3}')).toEqual({ theme: 5 });
    expect(parseStamps("nope")).toEqual({});
  });
});

describe("resolvePrefs", () => {
  it("takes the newer of each setting", () => {
    const r = resolvePrefs({ theme: "dark", look: "cards" }, { theme: 200, look: 50 }, { values: { theme: "light", look: "clean" }, at: { theme: 100, look: 100 } });
    expect(r.stored).toEqual({ theme: "dark", look: "clean" });
    expect(r.at).toEqual({ theme: 200, look: 100 });
    expect(r.push).toEqual({ values: { theme: "dark" }, at: { theme: 200 } });
  });

  it("brings another device's change in, with nothing to push", () => {
    const r = resolvePrefs({ theme: "dark" }, { theme: 100 }, { values: { theme: "light" }, at: { theme: 300 } });
    expect(r.stored.theme).toBe("light");
    expect(r.push).toBeNull();
  });

  it("keeps device-only settings from the cookie and never pushes them", () => {
    const r = resolvePrefs({ privacy: "on", split: 40 }, {}, { values: {}, at: {} });
    expect(r.stored).toEqual({ privacy: "on", split: 40 });
    expect(r.push).toBeNull();
  });

  it("a cookie from before sharing fills gaps but never overrides", () => {
    const r = resolvePrefs({ theme: "dark", look: "cards" }, {}, { values: { theme: "light" }, at: { theme: 10 } });
    expect(r.stored).toEqual({ theme: "light", look: "cards" });
    expect(r.push).toEqual({ values: { look: "cards" }, at: { look: 0 } });
  });

  it("a reset here (stamp, no value) goes up and drops the shared value", () => {
    const r = resolvePrefs({}, { theme: 500 }, { values: { theme: "light" }, at: { theme: 100 } });
    expect(r.stored).toEqual({});
    expect(r.push).toEqual({ values: {}, at: { theme: 500 } });
    expect(mergeShared({ values: { theme: "light" }, at: { theme: 100 } }, r.push!)).toEqual({ values: {}, at: { theme: 500 } });
  });

  it("without a shared copy, the cookie stands alone", () => {
    expect(resolvePrefs({ theme: "dark" }, {}, null)).toEqual({ stored: { theme: "dark" }, at: {}, push: null });
  });
});

describe("mergeShared", () => {
  it("newer stamp wins, ties and older keep the copy", () => {
    const store = { values: { theme: "light" as const }, at: { theme: 100 } };
    expect(mergeShared(store, { values: { theme: "dark" }, at: { theme: 100 } }).values.theme).toBe("light");
    expect(mergeShared(store, { values: { theme: "dark" }, at: { theme: 50 } }).values.theme).toBe("light");
    expect(mergeShared(store, { values: { theme: "dark" }, at: { theme: 150 } }).values.theme).toBe("dark");
  });
});

describe("cleanSharedPrefs", () => {
  it("drops bad values and device-only settings", () => {
    expect(cleanSharedPrefs({ values: { theme: "purple", look: "cards", privacy: "on" }, at: { look: 3 } })).toEqual({ values: { look: "cards" }, at: { look: 3 } });
    expect(cleanSharedPrefs(null)).toEqual({ values: {}, at: {} });
  });
});

describe("stampChanges", () => {
  it("stamps set, changed and dropped settings only", () => {
    const at = stampChanges({ theme: "dark", look: "cards", privacy: "on" }, { theme: "dark", density: "focused", privacy: "off" }, { theme: 1 }, 99);
    expect(at).toEqual({ theme: 1, look: 99, density: 99 });
  });

  it("a change made after adopting another device's newer stamp outranks it, even with a slow clock", () => {
    // The iPad set Frosted at 5000 by its clock; this laptop adopted that, and its clock reads 4000.
    const shared = { values: { cardOpacity: "frosted" as const }, at: { cardOpacity: 5000 } };
    const adopted = resolvePrefs({}, {}, shared);
    const at = stampChanges(adopted.stored, { cardOpacity: "sheer" }, adopted.at, 4000);
    expect(at.cardOpacity).toBe(5001);
    const next = resolvePrefs({ cardOpacity: "sheer" }, at, shared);
    expect(next.stored.cardOpacity).toBe("sheer");
    expect(next.push?.values.cardOpacity).toBe("sheer");
  });
});
