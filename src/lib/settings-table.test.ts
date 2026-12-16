import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS } from "./settings-registry";
import { settingsTable, withSettingsTable } from "./settings-table";

const DOC = join(__dirname, "../../docs/REFERENCE.md");

describe("settings table", () => {
  it("has a row per setting", () => {
    expect(settingsTable().split("\n")).toHaveLength(SETTINGS.length + 2);
  });

  it("is current in docs/REFERENCE.md (run `npm run docs:settings` to refresh)", () => {
    const doc = readFileSync(DOC, "utf8");
    const next = withSettingsTable(doc);
    expect(next, "REFERENCE.md lost its settings-table markers").not.toBeNull();
    if (process.env.UPDATE_SETTINGS_DOC === "1" && next !== doc) writeFileSync(DOC, next!);
    else expect(next).toBe(doc);
  });
});
