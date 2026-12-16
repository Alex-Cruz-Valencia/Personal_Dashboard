import { describe, expect, it } from "vitest";
import { firstRunProgress, firstRunSteps, showFirstRun } from "./first-run";

const rows = (states: Record<string, string>) => Object.entries(states).map(([id, state]) => ({ id, state })) as never;

describe("first-run checklist", () => {
  it("runs fastest first, with Google last and optional", () => {
    const s = firstRunSteps({ rows: rows({}), google: "unavailable", storage: "file", hosted: false });
    expect(s.map((x) => [x.id, x.time, x.optional])).toEqual([
      ["weather", "1 min", false],
      ["todoist", "2 min", false],
      ["calendar", "2 min", false],
      ["google", "~15 min", true],
    ]);
  });

  it("asks for Redis only on a hosted deployment, first", () => {
    const hosted = firstRunSteps({ rows: rows({}), google: "unavailable", storage: "file", hosted: true });
    expect(hosted[0]).toMatchObject({ id: "storage", done: false, optional: false });
  });

  it("counts a step done only when it works", () => {
    const s = firstRunSteps({ rows: rows({ weather: "working", todoist: "problem" }), google: "connect", storage: "redis", hosted: true });
    expect(s.map((x) => [x.id, x.done])).toEqual([["storage", true], ["weather", true], ["todoist", false], ["calendar", false], ["google", false]]);
    expect(s.find((x) => x.id === "google")?.todo).toMatch(/Connect Google/);
  });

  it("counts the calendar from either a calendar link or Google", () => {
    const link = firstRunSteps({ rows: rows({ ical: "working" }), google: "unavailable", storage: "file", hosted: false });
    expect(link.find((x) => x.id === "calendar")?.done).toBe(true);
    expect(link.find((x) => x.id === "google")?.done).toBe(false);
    const google = firstRunSteps({ rows: rows({ ical: "missing" }), google: "connected", storage: "file", hosted: false });
    expect(google.find((x) => x.id === "calendar")?.done).toBe(true);
    const broken = firstRunSteps({ rows: rows({ ical: "problem" }), google: "unavailable", storage: "file", hosted: false });
    expect(broken.find((x) => x.id === "calendar")?.done).toBe(false);
  });

  it("counts and hides on the required steps only", () => {
    const s = firstRunSteps({ rows: rows({ weather: "working", todoist: "ready", ical: "working" }), google: "unavailable", storage: "redis", hosted: true });
    expect(firstRunProgress(s)).toEqual({ done: 4, total: 4 });
    expect(showFirstRun(s)).toBe(false);
    const partial = firstRunSteps({ rows: rows({ weather: "working" }), google: "connected", storage: "file", hosted: false });
    expect(firstRunProgress(partial)).toEqual({ done: 2, total: 3 });
    expect(showFirstRun(partial)).toBe(true);
  });
});
