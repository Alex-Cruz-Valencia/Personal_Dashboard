import { describe, expect, it } from "vitest";
import { shortSpan, tabGlance, type TabGlanceInput } from "./tab-title";
import type { AgendaEvent } from "./types";

const ev = (name: string, start: number, end: number, extra: Partial<AgendaEvent> = {}) => ({ name, start, end, ...extra }) as AgendaEvent;
const agenda = [ev("Standup", 9.5, 9.75), ev("Design review with the whole team", 14, 15)];
const base: TabGlanceInput = { mode: "counts", privacy: false, agenda, nowHour: 9.3, tasks: [{}, {}, { overdueDays: 2 }] };

describe("shortSpan", () => {
  it("reads minutes and hours", () => {
    expect(shortSpan(12)).toBe("12m");
    expect(shortSpan(0.2)).toBe("1m");
    expect(shortSpan(60)).toBe("1h");
    expect(shortSpan(65)).toBe("1h 5m");
  });
});

describe("tabGlance", () => {
  it("counts only by default: no event name", () => {
    expect(tabGlance(base)).toBe("Event in 12m · 2 due · 1 late");
  });

  it("names the event when asked", () => {
    expect(tabGlance({ ...base, mode: "names" })).toBe("Standup in 12m · 2 due · 1 late");
  });

  it("never names it in privacy mode", () => {
    expect(tabGlance({ ...base, mode: "names", privacy: true })).toBe("Event in 12m · 2 due · 1 late");
  });

  it("says when the current event ends", () => {
    expect(tabGlance({ ...base, mode: "names", nowHour: 9.6, tasks: [] })).toBe("Standup ends in 9m");
  });

  it("cuts long names", () => {
    expect(tabGlance({ ...base, mode: "names", nowHour: 12, tasks: null })).toBe("Design review with the… in 2h");
  });

  it("leaves out free and all-day events", () => {
    const only = [ev("Holiday", 0, 24), ev("Gym", 10, 11, { free: true })];
    expect(tabGlance({ ...base, agenda: only, tasks: [{}] })).toBe("1 due");
  });

  it("drops a part whose source isn't live", () => {
    expect(tabGlance({ ...base, agenda: null })).toBe("2 due · 1 late");
    expect(tabGlance({ ...base, tasks: null })).toBe("Event in 12m");
  });

  it("is null with nothing to say or when off", () => {
    expect(tabGlance({ ...base, agenda: null, tasks: null })).toBeNull();
    expect(tabGlance({ ...base, nowHour: 20, tasks: [] })).toBeNull();
    expect(tabGlance({ ...base, mode: "off" })).toBeNull();
  });
});
