import { describe, expect, it } from "vitest";
import { SETTINGS } from "./settings-registry";
import { DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";

describe("Do next setting", () => {
  it("defaults to on", () => {
    expect(DEFAULT_SETTINGS.doNext).toBe("on");
    expect(parseSettings({}).doNext).toBe("on");
  });

  it("reads ?donext= and ignores unknown values", () => {
    expect(parseSettings({ donext: "off" }).doNext).toBe("off");
    expect(parseSettings({ donext: "maybe" }).doNext).toBe("on");
  });

  it("keeps a valid stored value, drops a bad one, and lets the query win", () => {
    expect(readStoredSettings(JSON.stringify({ doNext: "off" })).doNext).toBe("off");
    expect(readStoredSettings(JSON.stringify({ doNext: "no" })).doNext).toBeUndefined();
    expect(parseSettings({ donext: "on" }, { doNext: "off" }).doNext).toBe("on");
    expect(parseSettings({}, { doNext: "off" }).doNext).toBe("off");
  });

  it("is in the quick menu for My day", () => {
    const def = SETTINGS.find((d) => d.kind === "choice" && d.key === "doNext");
    expect(def).toMatchObject({ quick: true, pages: ["day"] });
  });
});
