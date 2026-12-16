import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";

describe("source logos setting", () => {
  it("defaults to on (color)", () => {
    expect(DEFAULT_SETTINGS.sourceLogos).toBe("color");
    expect(parseSettings({}).sourceLogos).toBe("color");
  });

  it("reads ?logos= and ignores unknown values", () => {
    expect(parseSettings({ logos: "off" }).sourceLogos).toBe("off");
    expect(parseSettings({ logos: "neon" }).sourceLogos).toBe("color");
  });

  it("keeps a valid stored value and drops a bad one", () => {
    expect(readStoredSettings(JSON.stringify({ sourceLogos: "off" })).sourceLogos).toBe("off");
    expect(readStoredSettings(JSON.stringify({ sourceLogos: "quiet" })).sourceLogos).toBeUndefined();
  });

  it("lets the query win over the stored value", () => {
    expect(parseSettings({ logos: "color" }, { sourceLogos: "off" }).sourceLogos).toBe("color");
    expect(parseSettings({}, { sourceLogos: "off" }).sourceLogos).toBe("off");
  });
});

describe("tab title setting", () => {
  it("defaults to counts only and reads ?tabtitle=", () => {
    expect(parseSettings({}).tabTitle).toBe("counts");
    expect(parseSettings({ tabtitle: "names" }).tabTitle).toBe("names");
    expect(parseSettings({ tabtitle: "loud" }).tabTitle).toBe("counts");
  });

  it("keeps a valid stored value and drops a bad one", () => {
    expect(readStoredSettings(JSON.stringify({ tabTitle: "off" })).tabTitle).toBe("off");
    expect(readStoredSettings(JSON.stringify({ tabTitle: "x" })).tabTitle).toBeUndefined();
  });
});
