import { describe, expect, it } from "vitest";
import { CARD_OPACITIES, DEFAULT_SETTINGS, parseSettings, readStoredSettings } from "./settings";

describe("card opacity setting", () => {
  it("defaults to subtle (97%)", () => {
    expect(DEFAULT_SETTINGS.cardOpacity).toBe("subtle");
    expect(parseSettings({}).cardOpacity).toBe("subtle");
  });

  it("offers four named steps, most opaque first", () => {
    expect(CARD_OPACITIES).toEqual(["solid", "subtle", "sheer", "frosted"]);
  });

  it("reads ?opacity= and ignores unknown values", () => {
    for (const step of CARD_OPACITIES) expect(parseSettings({ opacity: step }).cardOpacity).toBe(step);
    expect(parseSettings({ opacity: "50" }).cardOpacity).toBe("subtle");
    expect(parseSettings({ opacity: ["frosted", "solid"] }).cardOpacity).toBe("frosted");
  });

  it("keeps a valid stored value and drops a bad one", () => {
    expect(readStoredSettings(JSON.stringify({ cardOpacity: "sheer" })).cardOpacity).toBe("sheer");
    expect(readStoredSettings(JSON.stringify({ cardOpacity: 0.6 })).cardOpacity).toBeUndefined();
    expect(readStoredSettings(JSON.stringify({ cardOpacity: "glass" })).cardOpacity).toBeUndefined();
  });

  it("lets the query win over the stored value", () => {
    expect(parseSettings({ opacity: "solid" }, { cardOpacity: "frosted" }).cardOpacity).toBe("solid");
    expect(parseSettings({}, { cardOpacity: "frosted" }).cardOpacity).toBe("frosted");
  });
});
