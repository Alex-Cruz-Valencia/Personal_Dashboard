import { describe, expect, it } from "vitest";
import { batchProblem, pendingBatches } from "./ai-work-plan";

describe("pendingBatches", () => {
  it("skips kept ids, keeps queue order, batches and caps", () => {
    expect(pendingBatches(["a", "b", "c", "d", "e"], new Set(["b"]), 2, 9)).toEqual([["a", "c"], ["d", "e"]]);
    expect(pendingBatches(["a", "b", "c", "d", "e"], new Set(), 2, 1)).toEqual([["a", "b"]]);
    expect(pendingBatches(["a", "a", "b"], new Set(), 6, 3)).toEqual([["a", "b"]]);
    expect(pendingBatches(["a"], new Set(["a"]), 6, 3)).toEqual([]);
  });
});

describe("batchProblem", () => {
  const current = new Set(["a", "b", "c"]);
  it("accepts a batch of current ids", () => {
    expect(batchProblem(["a", "c"], current, 6)).toBeNull();
  });
  it("refuses what isn't one batch of waiting items", () => {
    expect(batchProblem([], current, 6)).toMatch(/non-empty/);
    expect(batchProblem("a", current, 6)).toMatch(/non-empty/);
    expect(batchProblem(["a", "b", "c"], current, 2)).toMatch(/at most 2/);
    expect(batchProblem(["a", 3], current, 6)).toMatch(/strings/);
    expect(batchProblem(["a", "a"], current, 6)).toMatch(/repeat/);
    expect(batchProblem(["a", "z"], current, 6)).toMatch(/no longer waiting/);
  });
});
