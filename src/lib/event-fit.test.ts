import { describe, expect, it } from "vitest";
import { blockHeight, eventFit } from "./event-fit";

describe("eventFit", () => {
  it("steps the type down as the day view's blocks get shorter", () => {
    // 56px an hour: 15, 20, 30, 45 and 60 minutes.
    const fits = [15, 25, 30, 45, 60].map((m) => eventFit(blockHeight((m / 60) * 56, "day"), "day").fit);
    expect(fits).toEqual(["tiny", "small", "line", "full", "full"]);
  });

  it("keeps a 15-minute block inside its slot, and a 5-minute one readable", () => {
    expect(blockHeight(14, "day")).toBeLessThanOrEqual(14);
    expect(blockHeight(5, "day")).toBe(13);
  });

  it("gives the time its own line only when there's room, then lets the name wrap", () => {
    expect(eventFit(39, "day").timeLine).toBe(false);
    expect(eventFit(40, "day")).toMatchObject({ timeLine: true, titleLines: 1 });
    // An hour beside another event: two lines of name, then the time.
    expect(eventFit(54, "day").titleLines).toBe(2);
    expect(eventFit(82, "day").titleLines).toBe(3);
    expect(eventFit(82, "day", true)).toMatchObject({ whereLine: true, titleLines: 2 });
    expect(eventFit(600, "day").titleLines).toBe(4);
  });

  it("has only one smaller step in the week, whose type is small already", () => {
    expect(eventFit(15, "week").fit).toBe("tiny");
    expect(eventFit(20, "week").fit).toBe("line");
    expect(eventFit(66, "week").titleLines).toBe(3);
  });
});
