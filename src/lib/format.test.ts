import { describe, expect, it, test } from "vitest";
import { footLeft, greetingFor, taskCountLabel } from "./format";

it("doesn't claim a block is underway when the day is over", () => {
  expect(footLeft([], 21)).toBe("No more meetings today");
});

it("greets without a name when none is set", () => {
  expect(greetingFor(9, "Sam")).toBe("Good morning, Sam.");
  expect(greetingFor(9, "")).toBe("Good morning.");
  expect(greetingFor(2, " ")).toBe("Still up?");
});

describe("taskCountLabel", () => {
  const t = (priority: 1 | 2 | 3) => ({ priority }) as unknown as Parameters<typeof taskCountLabel>[0][number];
  test("counts every task when nothing is hidden", () => {
    expect(taskCountLabel([t(1), t(2)])).toBe("1 urgent · 2 total");
  });
  test("says how many Focused view hides", () => {
    expect(taskCountLabel([t(1), t(2)], 5)).toBe("1 urgent · 2 shown of 5");
  });
});
