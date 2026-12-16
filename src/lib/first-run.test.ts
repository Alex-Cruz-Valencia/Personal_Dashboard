import { describe, expect, it } from "vitest";
import { firstRunSteps, showFirstRun } from "./first-run";

const rows = (states: Record<string, string>) => Object.entries(states).map(([id, state]) => ({ id, state })) as never;

describe("first-run checklist", () => {
  it("asks for Redis only on a hosted deployment", () => {
    expect(firstRunSteps({ rows: rows({}), google: "unavailable", storage: "file", hosted: false }).map((s) => s.id)).toEqual(["weather", "google", "todoist"]);
    const hosted = firstRunSteps({ rows: rows({}), google: "unavailable", storage: "file", hosted: true });
    expect(hosted[0]).toMatchObject({ id: "storage", done: false });
  });
  it("counts a step done only when it works", () => {
    const s = firstRunSteps({ rows: rows({ weather: "working", todoist: "problem" }), google: "connect", storage: "redis", hosted: true });
    expect(s.map((x) => [x.id, x.done])).toEqual([["storage", true], ["weather", true], ["google", false], ["todoist", false]]);
    expect(s.find((x) => x.id === "google")?.todo).toMatch(/Connect Google/);
  });
  it("hides once everything is done", () => {
    const s = firstRunSteps({ rows: rows({ weather: "working", todoist: "ready" }), google: "connected", storage: "redis", hosted: true });
    expect(showFirstRun(s)).toBe(false);
  });
});
