import { describe, expect, it } from "vitest";
import { CARD_OPACITIES, DEFAULT_SETTINGS, GLASS_OPACITIES, parseSettings, readStoredSettings } from "./settings";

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

describe("glass opacity setting", () => {
  it("defaults to frosted, Glass as designed, apart from the Solid default", () => {
    expect(DEFAULT_SETTINGS.glassOpacity).toBe("frosted");
    expect(parseSettings({}).glassOpacity).toBe("frosted");
    expect(parseSettings({}).cardOpacity).toBe("subtle");
  });

  it("offers four named steps, most see-through first", () => {
    expect(GLASS_OPACITIES).toEqual(["clear", "frosted", "milky", "solid"]);
  });

  it("reads ?glass= and ignores unknown values", () => {
    for (const step of GLASS_OPACITIES) expect(parseSettings({ glass: step }).glassOpacity).toBe(step);
    expect(parseSettings({ glass: "subtle" }).glassOpacity).toBe("frosted");
  });

  it("keeps each surface's pick separately", () => {
    const stored = readStoredSettings(JSON.stringify({ cardOpacity: "solid", glassOpacity: "clear" }));
    expect(stored).toMatchObject({ cardOpacity: "solid", glassOpacity: "clear" });
    expect(readStoredSettings(JSON.stringify({ glassOpacity: "sheer" })).glassOpacity).toBeUndefined();
  });

  it("lets the query win over the stored value", () => {
    expect(parseSettings({ glass: "milky" }, { glassOpacity: "clear" }).glassOpacity).toBe("milky");
  });
});
