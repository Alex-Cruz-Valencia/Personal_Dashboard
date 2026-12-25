import { describe, expect, it } from "vitest";
import {
  addWaiting,
  bump,
  checkNow,
  cycleTitle,
  extend,
  finishCheckIn,
  isCycle,
  nextFocus,
  phaseMs,
  readyForDeeper,
  remainingMs,
  settle,
  startCycle,
  tallyFor,
  tallyLine,
  WAITING_MAX,
} from "./focus-cycle";

const MIN = 60_000;
const T0 = 1_800_000_000_000;

describe("focus cycle", () => {
  it("starts with a 30-minute focus block by default preset", () => {
    const c = startCycle("30", T0, 9.5, "Write the report", "t1");
    expect(c).toMatchObject({ phase: "focus", round: 1, startedAt: T0, endsAt: T0 + 30 * MIN, taskId: "t1", startHour: 9.5 });
    expect(remainingMs(c, T0 + 10 * MIN)).toBe(20 * MIN);
  });

  it("uses each preset's lengths and a long break after the third block", () => {
    expect(phaseMs({ preset: "45", round: 1, phase: "focus" })).toBe(45 * MIN);
    expect(phaseMs({ preset: "45", round: 1, phase: "break" })).toBe(10 * MIN);
    expect(phaseMs({ preset: "20", round: 2, phase: "checkin" })).toBe(5 * MIN);
    expect(phaseMs({ preset: "30", round: 3, phase: "break" })).toBe(20 * MIN);
  });

  it("goes focus → check-in → break → ready on its own, and waits there", () => {
    const c = startCycle("30", T0, 9);
    const a = settle(c, T0 + 30 * MIN);
    expect(a.cycle.phase).toBe("checkin");
    expect(a.passed).toEqual(["focus"]);
    const b = settle(a.cycle, T0 + 35 * MIN);
    expect(b.cycle.phase).toBe("break");
    expect(b.passed).toEqual(["checkin"]);
    const r = settle(b.cycle, T0 + 40 * MIN);
    expect(r.cycle.phase).toBe("ready");
    expect(settle(r.cycle, T0 + 600 * MIN).passed).toEqual([]);
  });

  it("catches up after the tab was closed through several phases", () => {
    const { cycle, passed } = settle(startCycle("30", T0, 9), T0 + 37 * MIN);
    expect(cycle.phase).toBe("break");
    expect(cycle.startedAt).toBe(T0 + 35 * MIN);
    expect(passed).toEqual(["focus", "checkin"]);
  });

  it("never starts the next focus block by itself", () => {
    const { cycle } = settle(startCycle("30", T0, 9), T0 + 5 * 60 * MIN);
    expect(cycle.phase).toBe("ready");
    const f = nextFocus(cycle, T0 + 5 * 60 * MIN, 14);
    expect(f).toMatchObject({ phase: "focus", round: 2, startHour: 14 });
  });

  it("Check now ends focus early, once", () => {
    const c = checkNow(startCycle("30", T0, 9), T0 + 12 * MIN);
    expect(c).toMatchObject({ phase: "checkin", early: true, startedAt: T0 + 12 * MIN, endsAt: T0 + 17 * MIN });
    expect(checkNow(c, T0 + 13 * MIN)).toBe(c);
  });

  it("finishing the check-in early goes straight to the break", () => {
    const c = finishCheckIn(checkNow(startCycle("30", T0, 9), T0 + 30 * MIN), T0 + 32 * MIN);
    expect(c).toMatchObject({ phase: "break", endsAt: T0 + 37 * MIN });
  });

  it("+10 works once per focus block", () => {
    const c = extend(startCycle("30", T0, 9));
    expect(c.endsAt).toBe(T0 + 40 * MIN);
    expect(extend(c)).toBe(c);
    const next = nextFocus(finishCheckIn(checkNow(c, T0 + 40 * MIN), T0 + 41 * MIN), T0 + 46 * MIN, 10);
    expect(next.extended).toBe(false);
  });

  it("starts a new round after the long break", () => {
    let c = startCycle("30", T0, 9);
    for (let i = 0; i < 2; i++) c = nextFocus(finishCheckIn(checkNow(c, T0), T0), T0, 9);
    expect(c.round).toBe(3);
    const longBreak = finishCheckIn(checkNow(c, T0), T0);
    expect(longBreak.endsAt - longBreak.startedAt).toBe(20 * MIN);
    expect(nextFocus(longBreak, T0, 9).round).toBe(1);
  });

  it("titles the tab by phase", () => {
    const c = startCycle("30", T0, 9, "Draft");
    expect(cycleTitle(c, "29:59")).toBe("29:59 · Draft");
    expect(cycleTitle(checkNow(c, T0), "4:00")).toBe("AI check-in 4:00");
    expect(cycleTitle(settle(c, T0 + 999 * MIN).cycle, "0:00")).toBe("Break's over · start focus");
  });

  it("only accepts a stored cycle that has the right shape", () => {
    expect(isCycle(startCycle("45", T0, 9))).toBe(true);
    expect(isCycle({ preset: "60", phase: "focus" })).toBe(false);
    expect(isCycle(null)).toBe(false);
  });
});

describe("tally", () => {
  it("counts blocks, early checks and overruns per day, keeping two weeks", () => {
    let t = bump({}, "2026-12-24", tallyFor(["focus"]));
    t = bump(t, "2026-12-24", { focus: 1, early: 1 });
    t = bump(t, "2026-12-24", tallyFor(["checkin"]));
    expect(t["2026-12-24"]).toEqual({ focus: 2, early: 1, overrun: 1 });
    expect(tallyLine(t["2026-12-24"])).toBe("Today: 2 focus blocks · 1 checked early · 1 check-in ran over");
    expect(tallyLine(undefined)).toBe("No focus blocks yet today.");
    for (let d = 1; d <= 20; d++) t = bump(t, `2026-11-${String(d).padStart(2, "0")}`, { focus: 1 });
    expect(Object.keys(t)).toHaveLength(14);
    expect(t["2026-12-24"]).toBeDefined();
  });
});

describe("waiting on", () => {
  it("trims, skips blanks and caps the list", () => {
    let l = addWaiting([], "  Claude: migrate   tests ", "a");
    expect(l).toEqual([{ id: "a", text: "Claude: migrate tests" }]);
    expect(addWaiting(l, "   ", "b")).toBe(l);
    for (let i = 0; i < 20; i++) l = addWaiting(l, `item ${i}`, `x${i}`);
    expect(l).toHaveLength(WAITING_MAX);
    expect(l.at(-1)?.text).toBe("item 19");
  });
});

describe("ready for 45/5/10", () => {
  const week = (focus: number, early = 0, overrun = 0) => ({ "2026-12-20": { focus, early, overrun } });
  it("suggests it after a week of steady blocks on 30/5/5", () => {
    expect(readyForDeeper(week(14, 1, 2), "2026-12-24", "30")).toBe(true);
  });
  it("waits for enough blocks, few early checks and on-time check-ins", () => {
    expect(readyForDeeper(week(8), "2026-12-24", "30")).toBe(false);
    expect(readyForDeeper(week(14, 4), "2026-12-24", "30")).toBe(false);
    expect(readyForDeeper(week(14, 0, 3), "2026-12-24", "30")).toBe(false);
  });
  it("only counts the last seven days, and only on 30/5/5", () => {
    expect(readyForDeeper({ "2026-12-10": { focus: 20, early: 0, overrun: 0 } }, "2026-12-24", "30")).toBe(false);
    expect(readyForDeeper(week(14), "2026-12-24", "45")).toBe(false);
  });
});
