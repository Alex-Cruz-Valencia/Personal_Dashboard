import { describe, expect, it } from "vitest";
import { ambientGlance, NEAR_MINUTES, needsYouCount } from "./ambient-glance";
import type { AttentionItem } from "./attention";
import type { AgendaEvent } from "./types";

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name, start, end, kind: "meeting", where: "", ...extra });
const agenda = [ev("Standup", 10, 10.25), ev("Review", 14, 15)];

describe("ambientGlance", () => {
  it("names the next event with a relative time", () => {
    const g = ambientGlance({ agenda, needs: 3, nowHour: 9.8, choice: "names" });
    expect(g?.event?.text).toBe("Standup in 12 min");
    expect(g?.event?.near).toBe(false);
    expect(g?.needs?.text).toBe("3 need you");
  });

  it("steps up at ten minutes or less", () => {
    const g = ambientGlance({ agenda, needs: null, nowHour: 10 - NEAR_MINUTES / 60, choice: "names" });
    expect(g?.event?.near).toBe(true);
    expect(ambientGlance({ agenda, needs: null, nowHour: 10 - 11 / 60, choice: "names" })?.event?.near).toBe(false);
  });

  it("shows what's under way, never stepped up", () => {
    const g = ambientGlance({ agenda, needs: 0, nowHour: 14.5, choice: "names" });
    expect(g?.event?.text).toBe("Review · 30 min left");
    expect(g?.event?.near).toBe(false);
    expect(g?.needs).toBeNull();
  });

  it("uses hours past an hour", () => {
    expect(ambientGlance({ agenda, needs: null, nowHour: 11, choice: "names" })?.event?.text).toBe("Review in 3h");
  });

  it("times only drops the name", () => {
    expect(ambientGlance({ agenda, needs: 1, nowHour: 9.8, choice: "times" })).toMatchObject({
      event: { text: "Next event in 12 min" },
      needs: { count: 1, text: "1 needs you" },
    });
    expect(ambientGlance({ agenda, needs: null, nowHour: 14.5, choice: "times" })?.event?.text).toBe("Event under way · 30 min left");
  });

  it("leaves out halves that aren't live and is null with nothing to say", () => {
    expect(ambientGlance({ agenda: null, needs: 2, nowHour: 9, choice: "names" })?.event).toBeNull();
    expect(ambientGlance({ agenda: null, needs: null, nowHour: 9, choice: "names" })).toBeNull();
    expect(ambientGlance({ agenda, needs: null, nowHour: 16, choice: "names" })).toBeNull();
  });

  it("is off when chosen", () => {
    expect(ambientGlance({ agenda, needs: 5, nowHour: 9, choice: "off" })).toBeNull();
  });

  it("skips free and all-day events", () => {
    const g = ambientGlance({ agenda: [ev("Hold", 9.5, 10, { free: true }), ev("Trip", 0, 24), ...agenda], needs: null, nowHour: 9, choice: "names" });
    expect(g?.event?.text).toBe("Standup in 1h");
  });
});

describe("needsYouCount", () => {
  it("adds the chips' counts, roll-ups included", () => {
    const items = [
      { id: "c1", kind: "conflict", label: "", title: "", detail: "", target: "arc" },
      { id: "overdue", kind: "overdue", label: "", title: "", detail: "", target: "tasks", count: 4 },
    ] as AttentionItem[];
    expect(needsYouCount(items)).toBe(5);
    expect(needsYouCount([])).toBe(0);
  });
});
