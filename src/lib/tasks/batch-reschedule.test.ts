import { describe, expect, it } from "vitest";
import { batchDue, dueName, parseMoves, planBatch, readBatchStatus, undoMoves, type DueLike } from "./batch-reschedule";

const TZ = "America/New_York";
const TODAY = "2026-12-16";
const due = (date: string, extra: Partial<DueLike> = {}): DueLike => ({ date, timezone: null, string: date, is_recurring: false, ...extra });

describe("dueName", () => {
  it("names a day like Todoist does", () => {
    expect(dueName("2026-12-17", TODAY)).toBe("Dec 17");
    expect(dueName("2027-01-02", TODAY)).toBe("Jan 2 2027");
    expect(dueName("2026-12-17T15:00:00", TODAY)).toBe("Dec 17 3:00 PM");
    expect(dueName("2026-12-17T00:30:00", TODAY)).toBe("Dec 17 12:30 AM");
    expect(dueName("2026-12-17T12:05:00", TODAY)).toBe("Dec 17 12:05 PM");
  });
});

describe("batchDue", () => {
  it("moves an all-day date and names it", () => {
    expect(batchDue(due("2026-12-14"), TODAY, TZ, TODAY)).toEqual({ date: TODAY, timezone: null, string: "Dec 16", lang: "en" });
  });

  it("keeps a floating time", () => {
    expect(batchDue(due("2026-12-13T15:00:00"), TODAY, TZ, TODAY)).toMatchObject({ date: "2026-12-16T15:00:00", string: "Dec 16 3:00 PM" });
  });

  it("keeps a repeat and its rule", () => {
    expect(batchDue(due("2026-12-12", { is_recurring: true, string: "every day" }), TODAY, TZ, TODAY)).toEqual({
      date: TODAY,
      string: "every day",
      is_recurring: true,
      timezone: null,
      lang: "en",
    });
  });

  it("keeps a fixed-zone time at the same clock, and lets Todoist name it", () => {
    const out = batchDue(due("2026-12-13T20:00:00Z", { timezone: TZ }), TODAY, TZ, TODAY);
    expect(out).toEqual({ date: "2026-12-16T20:00:00Z", timezone: TZ });
  });

  it("dates a task that had none", () => {
    expect(batchDue(null, TODAY, TZ, TODAY)).toEqual({ date: TODAY, string: "Dec 16", lang: "en" });
  });
});

describe("parseMoves", () => {
  it("takes a good list", () => {
    expect(parseMoves({ moves: [{ id: "abc", date: TODAY }] })).toEqual([{ id: "abc", date: TODAY }]);
    expect(parseMoves({ moves: [{ id: "abc", date: null }] })).toEqual([{ id: "abc", date: null }]);
  });

  it("refuses anything else, with a reason", () => {
    expect(parseMoves(null)).toMatch(/moves/);
    expect(parseMoves({ moves: [] })).toMatch(/moves/);
    expect(parseMoves({ moves: [{ id: "../x", date: TODAY }] })).toBe("Bad id.");
    expect(parseMoves({ moves: [{ id: "a", date: "today" }] })).toBe("Bad date.");
    expect(parseMoves({ moves: [{ id: "a", date: "2026-13-45" }] })).toBe("Bad date.");
    expect(parseMoves({ moves: [{ id: "a", date: TODAY }, { id: "a", date: TODAY }] })).toBe("Each task once.");
    expect(parseMoves({ moves: Array.from({ length: 101 }, (_, i) => ({ id: `t${i}`, date: TODAY })) })).toMatch(/100/);
  });
});

describe("planBatch and readBatchStatus", () => {
  let n = 0;
  const uuid = () => `u${++n}`;

  it("sends one item_update per task found, and maps Todoist's answer back per task", () => {
    n = 0;
    const plan = planBatch(
      [
        { id: "a", date: TODAY },
        { id: "gone", date: TODAY },
        { id: "b", date: TODAY },
      ],
      [
        { id: "a", due: due("2026-12-14") },
        { id: "b", due: due("2026-12-10T09:00:00") },
      ],
      TZ,
      TODAY,
      uuid,
    );
    expect(plan.missing).toEqual(["gone"]);
    expect(plan.commands.map((c) => [c.type, c.uuid, c.args.id])).toEqual([
      ["item_update", "u1", "a"],
      ["item_update", "u2", "b"],
    ]);
    const result = readBatchStatus({ u1: "ok", u2: { error: "Invalid argument value", error_code: 20 } }, plan.byUuid);
    expect(result).toEqual({ moved: [{ id: "a", from: "2026-12-14", to: TODAY }], failed: ["b"] });
  });

  it("takes a date off with due: null", () => {
    const plan = planBatch([{ id: "a", date: null }], [{ id: "a", due: due("2026-12-17") }], TZ, TODAY, () => "x");
    expect(plan.commands[0].args.due).toBeNull();
    expect([...plan.byUuid.values()]).toEqual([{ id: "a", from: "2026-12-17", to: null }]);
  });

  it("counts a command with no answer as not moved", () => {
    n = 0;
    const plan = planBatch([{ id: "a", date: TODAY }], [{ id: "a", due: due("2026-12-14") }], TZ, TODAY, uuid);
    expect(readBatchStatus(undefined, plan.byUuid)).toEqual({ moved: [], failed: ["a"] });
  });
});

describe("undoMoves", () => {
  it("sends each task back to its day, or to no date, skipping ones that didn't change", () => {
    expect(
      undoMoves([
        { id: "a", from: "2026-12-14", to: TODAY },
        { id: "b", from: null, to: TODAY },
        { id: "c", from: TODAY, to: TODAY },
      ]),
    ).toEqual([
      { id: "a", date: "2026-12-14" },
      { id: "b", date: null },
    ]);
  });
});
