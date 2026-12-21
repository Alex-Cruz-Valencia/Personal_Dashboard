import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings, type DashboardSettings } from "./settings";
import {
  backHref,
  placeLinks,
  carriedQuery,
  findSection,
  pinnedByUrl,
  quickRows,
  quickSettings,
  resetSection,
  SECTIONS,
  sectionKeys,
  SETTINGS,
  settingsFrom,
  settingsHref,
  visibility,
  withoutParam,
} from "./settings-registry";

const s = (patch: Partial<DashboardSettings> = {}): DashboardSettings => ({ ...DEFAULT_SETTINGS, ...patch });

describe("settings registry", () => {
  it("lists every saved setting once (the connection switches live in Connections)", () => {
    const listed = SETTINGS.flatMap((d) => (d.kind === "custom" ? d.keys : [d.key]));
    expect(new Set(listed).size).toBe(listed.length);
    const all = Object.keys(DEFAULT_SETTINGS).filter((k) => k !== "off");
    expect([...listed].sort()).toEqual(all.sort());
  });

  it("every option is a value the URL parameter actually sets", () => {
    for (const d of SETTINGS) {
      if (d.kind !== "choice") continue;
      for (const p of d.params) {
        for (const [value] of d.options) expect(parseSettings({ [p]: value })[d.key], `${p}=${value}`).toBe(value);
      }
    }
  });

  it("hour fields read their parameters", () => {
    for (const d of SETTINGS) if (d.kind === "hour") expect(parseSettings({ ...(d.key === "dayEnd" ? { dayStart: "6" } : {}), [d.params[0]]: "7" })[d.key]).toBe(7);
  });

  it("every setting has a label and a one-line description, in a known section", () => {
    for (const d of SETTINGS) {
      expect(d.label.length).toBeGreaterThan(2);
      expect(d.description).not.toMatch(/\n/);
      expect(findSection(d.section)).not.toBeNull();
    }
  });

  it("finds sections by id only", () => {
    expect(findSection("connections")?.title).toBe("Connections");
    expect(findSection("../etc")).toBeNull();
    expect(findSection(undefined)).toBeNull();
    expect(SECTIONS.map((x) => x.id)).toContain("advanced");
  });
});

describe("dependent options", () => {
  const def = (key: string) => SETTINGS.find((d) => d.kind !== "custom" && d.key === key)!;

  it("solid card opacity needs the Scene background and motion, and says so", () => {
    expect(visibility(def("cardOpacity"), s()).shown).toBe(true);
    const plain = visibility(def("cardOpacity"), s({ background: "plain" }));
    expect(plain.shown).toBe(false);
    expect(plain.note).toMatch(/Scene background/);
  });

  it("glass shows its own opacity and the solid one quietly steps aside", () => {
    expect(visibility(def("glassOpacity"), s({ surface: "glass" })).shown).toBe(true);
    expect(visibility(def("cardOpacity"), s({ surface: "glass" }))).toEqual({ shown: false, note: null });
    expect(visibility(def("glassOpacity"), s()).note).toBeNull();
  });

  it("light sky and sky time follow Sky", () => {
    for (const k of ["lightSky", "skyPart"]) {
      expect(visibility(def(k), s()).shown).toBe(true);
      expect(visibility(def(k), s({ skyTheme: "plain" })).note).toMatch(/Time of day/);
    }
  });
});

describe("quick menu", () => {
  it("keeps My day-only settings off Health", () => {
    const day = quickSettings("day").map((d) => d.label);
    const health = quickSettings("health").map((d) => d.label);
    expect(day).toContain("Density");
    expect(health).not.toContain("Density");
    expect(health).toEqual(expect.arrayContaining(["Theme", "Privacy mode", "Light palette"]));
  });
});

describe("quick menu rows", () => {
  const keys = (rows: ReturnType<typeof quickRows>) => rows.map((r) => r.def.key);

  it("offers the solid card opacity over the scene, with a live preview", () => {
    const rows = quickRows("day", s());
    const row = rows.find((r) => r.def.key === "cardOpacity")!;
    expect(row.note).toBeNull();
    expect(row.def.preview).toBe("cards");
    expect(keys(rows)).not.toContain("glassOpacity");
  });

  it("says why there's nothing to set on a plain background instead of hiding it", () => {
    const row = quickRows("health", s({ background: "plain" })).find((r) => r.def.key === "cardOpacity")!;
    expect(row.note).toMatch(/Scene background/);
  });

  it("swaps in glass's own opacity on Glass", () => {
    const rows = quickRows("day", s({ surface: "glass" }));
    expect(keys(rows)).toContain("glassOpacity");
    expect(keys(rows)).not.toContain("cardOpacity");
    expect(rows.find((r) => r.def.key === "glassOpacity")!.def.preview).toBe("glass");
  });
});

describe("reset", () => {
  it("drops only the section's fields, so env and defaults apply again", () => {
    const stored: Partial<DashboardSettings> = { theme: "dark", lightPalette: "clay", dayStart: 7, off: ["slack"], split: 60 };
    const { next, dropped } = resetSection(stored, "appearance");
    expect(next).toEqual({ dayStart: 7, off: ["slack"], split: 60 });
    expect(dropped).toEqual({ theme: "dark", lightPalette: "clay" });
  });

  it("calendar reset takes the width with it; undo puts back exactly what went", () => {
    const stored: Partial<DashboardSettings> = { pastEvents: "show", split: 60, theme: "light" };
    const { next, dropped } = resetSection(stored, "calendar");
    expect(next).toEqual({ theme: "light" });
    expect({ ...next, ...dropped }).toEqual(stored);
    expect(sectionKeys("calendar")).toEqual(["pastEvents", "split"]);
  });

  it("nothing saved, nothing dropped", () => {
    expect(resetSection({}, "general")).toEqual({ next: {}, dropped: {} });
  });
});

describe("links", () => {
  it("notices settings a URL is pinning", () => {
    const pins = pinnedByUrl({ theme: "dark", time: "24-hour", split: "60", now: "9" });
    expect(pins.get("theme")).toBe("theme");
    expect(pins.get("timeFormat")).toBe("time");
    expect(pins.get("split")).toBe("split");
    expect(pins.size).toBe(3);
  });

  it("carries presentation overrides, not previews or sign-in results", () => {
    expect(carriedQuery({ theme: "dark", now: "9", google: "connected", tz: "UTC" })).toBe("?theme=dark&tz=UTC");
    expect(settingsHref("connections", { palette: "clay" }, "health")).toBe("/settings/connections?palette=clay&from=health");
    expect(settingsHref(null, {}, "day")).toBe("/settings");
    expect(backHref({ palette: "clay", from: "health" }, "health")).toBe("/health?palette=clay");
  });

  it("only knows two places to go back to", () => {
    expect(settingsFrom("health")).toBe("health");
    expect(settingsFrom("https://evil.example")).toBe("day");
    expect(settingsFrom(undefined)).toBe("day");
  });

  it("drops one parameter and keeps the rest", () => {
    expect(withoutParam("/settings/appearance", { theme: "dark", from: "health" }, "theme")).toBe("/settings/appearance?from=health");
  });
});

describe("placeLinks", () => {
  it("lists the other pages, keeping presentation and location overrides only", () => {
    const q = { palette: "clay", lat: "40", now: "14.5", code: "secret" };
    expect(placeLinks("day", q, "day")).toEqual([
      { id: "health", label: "Health", href: "/health?palette=clay&lat=40" },
      { id: "settings", label: "Settings", href: "/settings?palette=clay&lat=40" },
    ]);
  });
  it("from Health, Settings remembers where it was opened", () => {
    expect(placeLinks("health", {}, "day").map((l) => l.href)).toEqual(["/", "/settings?from=health"]);
  });
  it("on Settings, offers both dashboards and keeps its own origin", () => {
    const links = placeLinks("settings", { from: "health", theme: "dark" }, "health");
    expect(links.map((l) => l.id)).toEqual(["day", "health"]);
    expect(links[0].href).toBe("/?theme=dark");
  });
});
