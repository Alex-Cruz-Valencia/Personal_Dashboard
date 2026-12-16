import { expect, it } from "vitest";
import { footLeft, greetingFor } from "./format";

it("doesn't claim a block is underway when the day is over", () => {
  expect(footLeft([], 21)).toBe("No more meetings today");
});

it("greets without a name when none is set", () => {
  expect(greetingFor(9, "Sam")).toBe("Good morning, Sam.");
  expect(greetingFor(9, "")).toBe("Good morning.");
  expect(greetingFor(2, " ")).toBe("Still up?");
});
