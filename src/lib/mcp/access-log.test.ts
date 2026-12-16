import { describe, expect, it } from "vitest";
import { addToLog, LOG_KEEP_MS, LOG_MAX, logEntry, logRows, pruneLog, taskIdFor, validLogEntry } from "./access-log";

const now = Date.parse("2026-12-16T15:02:00Z");

describe("taskIdFor", () => {
  it("takes create_task's id from its result and the others' from their id argument", () => {
    expect(taskIdFor("create_task", { content: "Call the dentist" }, { created: { id: "6X7f9", content: "Call the dentist" } })).toBe("6X7f9");
    expect(taskIdFor("complete_task", { id: "123" }, { completed: "123" })).toBe("123");
    expect(taskIdFor("update_task", { id: "abc_d-1", content: "x" }, {})).toBe("abc_d-1");
  });

  it("keeps nothing for other tools or odd ids", () => {
    expect(taskIdFor("get_today", { id: "1" }, {})).toBeUndefined();
    expect(taskIdFor("save_ai_suggestions", { ids: ["1"] }, {})).toBeUndefined();
    expect(taskIdFor("complete_task", { id: "not an id!" }, {})).toBeUndefined();
    expect(taskIdFor("create_task", {}, null)).toBeUndefined();
  });
});

describe("logEntry", () => {
  it("keeps only the time, tool, caller, outcome and a write's task id", () => {
    const e = logEntry({ at: now, tool: "create_task", via: "token", ok: true, write: true, args: { content: "Private text", fromMessage: "key" }, result: { created: { id: "9", content: "Private text" } } });
    expect(e).toEqual({ at: now, tool: "create_task", via: "token", ok: true, write: true, taskId: "9" });
    expect(JSON.stringify(e)).not.toContain("Private");
  });

  it("marks a failed call, with no task id", () => {
    expect(logEntry({ at: now, tool: "complete_task", via: "token", ok: false, write: true, args: { id: "9" }, result: null })).toEqual({ at: now, tool: "complete_task", via: "token", ok: false, write: true });
    expect(logEntry({ at: now, tool: "get_messages", via: "read", ok: true, write: false, args: {}, result: { messages: ["x"] } })).toEqual({ at: now, tool: "get_messages", via: "read", ok: true });
  });
});

describe("pruneLog", () => {
  it("drops invalid and old entries and sorts newest first", () => {
    const fresh = { at: now - 1000, tool: "get_today", via: "chat", ok: true };
    const newer = { at: now, tool: "get_week", via: "token", ok: false };
    const old = { at: now - LOG_KEEP_MS - 1, tool: "get_today", via: "token", ok: true };
    const junk = [{ at: now, tool: "Get Today!", via: "token", ok: true }, { at: now, tool: "x", via: "someone", ok: true }, { at: now, tool: "x", via: "token", ok: true, args: undefined, taskId: "a b" }, "str", null];
    expect(pruneLog([fresh, old, newer, ...junk], now)).toEqual([newer, fresh]);
  });

  it("caps the log", () => {
    let log: unknown[] = [];
    for (let i = 0; i < LOG_MAX + 5; i++) log = addToLog(log, { at: now - i, tool: "get_today", via: "token", ok: true }, now);
    expect(log).toHaveLength(LOG_MAX);
    expect(validLogEntry(log[0])).toBe(true);
  });
});

describe("logRows", () => {
  it("shows the last 20 in the viewer's time zone", () => {
    const entries = Array.from({ length: 25 }, (_, i) => ({ at: now - i * 60_000, tool: "create_task", via: "token" as const, ok: true, write: true as const, taskId: "7" }));
    const rows = logRows(entries, "America/New_York");
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatchObject({ when: "Dec 16, 10:02 AM", tool: "create_task", who: "Claude Code", kind: "write", ok: true, taskId: "7" });
    expect(logRows([{ at: now, tool: "get_today", via: "read", ok: false }], "UTC", false)[0]).toMatchObject({ when: "Dec 16, 15:02", who: "Read-only token", kind: "read", ok: false, taskId: null });
  });
});
