import { expect, test } from "vitest";
import { DEFAULT_SETTINGS } from "./settings";
import { buildCommands, searchCommands } from "./command-menu";
import { SETTINGS } from "./settings-registry";

const all = buildCommands(DEFAULT_SETTINGS, {}, "day");
const titles = (q: string) => searchCommands(all, q).map((c) => c.title);

test("nothing typed lists pages, actions and sections only", () => {
  const r = searchCommands(all, "");
  expect(r.every((c) => c.kind === "page" || c.kind === "action" || c.kind === "section")).toBe(true);
  expect(r[0].title).toBe("My day");
});

test("a value typed finds the option to set it", () => {
  expect(titles("dark")[0]).toBe("Theme: Dark");
  const opt = searchCommands(all, "dark")[0];
  expect(opt.patch).toEqual({ theme: "dark" });
});

test("a setting's name finds the setting before its options", () => {
  const r = searchCommands(all, "theme");
  expect(r[0]).toMatchObject({ kind: "setting", title: "Theme" });
  expect(r[0].href).toBe("/settings/appearance#set-theme");
});

test("every word must match, in title or keywords", () => {
  expect(titles("palette clay")).toContain("Light palette: Desert clay");
  expect(titles("palette zzz")).toEqual([]);
});

test("the option in use is marked current", () => {
  const cur = all.find((c) => c.id === `option:theme:${DEFAULT_SETTINGS.theme}`);
  expect(cur?.current).toBe(true);
  expect(cur?.hint).toBe("Current");
});

test("links carry presentation params and come back to Health", () => {
  const h = buildCommands(DEFAULT_SETTINGS, { theme: "dark", now: "14" }, "health");
  expect(h.find((c) => c.id === "page:health")?.href).toBe("/health?theme=dark");
  expect(h.find((c) => c.id === "section:privacy")?.href).toBe("/settings/privacy?theme=dark&from=health");
});

test("every registry setting is reachable, and shared labels appear once", () => {
  const ids = new Set(all.map((c) => c.id));
  const labels = all.filter((c) => c.kind === "setting").map((c) => c.title);
  expect(new Set(labels).size).toBe(labels.length);
  for (const d of SETTINGS) {
    const id = `setting:${d.kind === "custom" ? d.id : d.key}`;
    const twin = SETTINGS.some((o) => o !== d && o.label === d.label);
    if (!twin) expect(ids.has(id)).toBe(true);
  }
});

test("the Health page entry is left out where Health isn't set up", () => {
    expect(buildCommands(DEFAULT_SETTINGS, {}, "day", false).some((c) => c.id === "page:health")).toBe(false);
    expect(buildCommands(DEFAULT_SETTINGS, {}, "day", true).some((c) => c.id === "page:health")).toBe(true);
});

test("keyboard shortcuts are found and open the overlay", () => {
  const r = searchCommands(all, "keyboard");
  expect(r[0]).toMatchObject({ id: "shortcuts", event: "dashboard:shortcuts" });
  expect(titles("next week")).toContain("W — Next week");
  expect(searchCommands(all, "").some((c) => c.kind === "shortcut")).toBe(false);
});

test("the weekly review opens in place on My day and by link elsewhere", () => {
  expect(titles("weekly")[0]).toBe("Weekly review");
  const here = all.find((c) => c.id === "action:weekly-review");
  expect(here).toMatchObject({ event: "dashboard:weekly-review" });
  expect(here?.href).toBeUndefined();
  const away = buildCommands(DEFAULT_SETTINGS, { theme: "dark" }, "health").find((c) => c.id === "action:weekly-review");
  expect(away?.href).toBe("/?theme=dark&review=week");
  expect(away?.event).toBeUndefined();
});

test("Add a task is listed only where Quick Add works, and found by its words", () => {
  expect(buildCommands(DEFAULT_SETTINGS, {}, "day", true, false).some((c) => c.id === "action:quick-add")).toBe(false);
  const withQuick = buildCommands(DEFAULT_SETTINGS, {}, "day", true, true);
  const add = withQuick.find((c) => c.id === "action:quick-add");
  expect(add).toMatchObject({ kind: "action", action: "quick-add", hint: "Q" });
  expect(searchCommands(withQuick, "")[0].id).toBe("action:quick-add");
  expect(searchCommands(withQuick, "quick add")[0].id).toBe("action:quick-add");
  expect(searchCommands(withQuick, "todo")[0].id).toBe("action:quick-add");
});
