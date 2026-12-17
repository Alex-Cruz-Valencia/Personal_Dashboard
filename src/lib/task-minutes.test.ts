import { describe, expect, it } from "vitest";
import { DEFAULT_TASK_MINUTES, hasEstimate, taskMinutes } from "./task-minutes";

describe("taskMinutes", () => {
  it("uses the task's own duration", () => {
    expect(taskMinutes({ durationMinutes: 45 })).toBe(45);
    expect(hasEstimate({ durationMinutes: 45 })).toBe(true);
  });
  it("falls back to the one default for missing, null, zero or negative durations", () => {
    for (const durationMinutes of [undefined, null, 0, -5]) {
      expect(taskMinutes({ durationMinutes })).toBe(DEFAULT_TASK_MINUTES);
      expect(hasEstimate({ durationMinutes })).toBe(false);
    }
  });
  it("is half an hour", () => {
    expect(DEFAULT_TASK_MINUTES).toBe(30);
  });
});
