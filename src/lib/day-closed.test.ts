import { describe, expect, it } from "vitest";
import { closedDayFor, closesDay, isDayClosed } from "./day-closed";

describe("isDayClosed", () => {
  it("holds the same evening", () => {
    expect(isDayClosed("2026-12-16", "2026-12-16", 22, 6)).toBe(true);
  });
  it("holds after midnight until morning", () => {
    expect(isDayClosed("2026-12-16", "2026-12-17", 1.5, 6)).toBe(true);
    expect(isDayClosed("2026-12-16", "2026-12-17", 5.99, 6)).toBe(true);
  });
  it("lets go at morning", () => {
    expect(isDayClosed("2026-12-16", "2026-12-17", 6, 6)).toBe(false);
    expect(isDayClosed("2026-12-16", "2026-12-17", 14, 6)).toBe(false);
  });
  it("forgets older days and nothing stored", () => {
    expect(isDayClosed("2026-12-14", "2026-12-16", 2, 6)).toBe(false);
    expect(isDayClosed(null, "2026-12-16", 22, 6)).toBe(false);
  });
  it("crosses month and year ends", () => {
    expect(isDayClosed("2026-12-31", "2027-01-01", 3, 6)).toBe(true);
  });
});

describe("closedDayFor", () => {
  it("names tonight, or last night after midnight", () => {
    expect(closedDayFor("2026-12-16", 22, 6)).toBe("2026-12-16");
    expect(closedDayFor("2026-12-17", 0.5, 6)).toBe("2026-12-16");
    expect(isDayClosed(closedDayFor("2026-12-17", 0.5, 6), "2026-12-17", 0.6, 6)).toBe(true);
  });
});

describe("closesDay", () => {
  it("only a finished night review closes the day", () => {
    expect(closesDay("night", 0)).toBe(true);
    expect(closesDay("night", 2)).toBe(false);
    expect(closesDay("morning", 0)).toBe(false);
  });
});
