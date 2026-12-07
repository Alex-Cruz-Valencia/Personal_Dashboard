import { describe, expect, it } from "vitest";
import type { ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem } from "@/lib/types";
import { batchReady, findHomes, nextAfter, shortDate, shortTime, suggestionLine } from "./clarify-batch";

const TODAY = "2026-12-05";
const projects = [
  { id: "in", name: "Inbox", inbox: true },
  { id: "ev", name: "Evergreen" },
  { id: "wo", name: "Waiting on" },
  { id: "sd", name: " Someday " },
];
const homes = findHomes(projects);
const task: ClarifyItem = { kind: "task", id: "t1", title: "evie thing", addedAt: 0 };
const email: ClarifyItem = { kind: "email", id: "e1", messageId: "m1", title: "Lab", addedAt: 0 };
const s = (over: Partial<ClarifySuggestion>): ClarifySuggestion => ({
  id: "t1",
  outcome: "task",
  title: "Send Evie the numbers",
  projectId: null,
  date: null,
  start: null,
  end: null,
  priority: 4,
  label: null,
  reason: "",
  ask: null,
  ...over,
});

describe("findHomes", () => {
  it("finds Waiting on and Someday by name, never Inbox", () => {
    expect(homes).toEqual({ waitingId: "wo", somedayId: "sd" });
    expect(findHomes([{ id: "x", name: "Someday", inbox: true }])).toEqual({ waitingId: undefined, somedayId: undefined });
  });
});

describe("batchReady", () => {
  it("needs a project for a task and a full time for an event", () => {
    expect(batchReady(task, s({}), homes)).toBe(false);
    expect(batchReady(task, s({ projectId: "ev" }), homes)).toBe(true);
    expect(batchReady(email, s({ id: "e1", outcome: "event", date: TODAY, start: "15:00" }), homes)).toBe(false);
    expect(batchReady(email, s({ id: "e1", outcome: "event", date: TODAY, start: "15:00", end: "16:00" }), homes)).toBe(true);
    expect(batchReady(email, s({ id: "e1", outcome: "event", date: TODAY, start: "15:00", end: "14:00" }), homes)).toBe(false);
  });

  it("never applies an open question, a reply, a delete, or a suggestion for another item", () => {
    expect(batchReady(task, s({ projectId: "ev", ask: { question: "Which?", choices: ["A", "B"] } }), homes)).toBe(false);
    expect(batchReady(email, s({ id: "e1", outcome: "reply" }), homes)).toBe(false);
    expect(batchReady(task, s({ outcome: "trash" }), homes)).toBe(false);
    expect(batchReady(task, s({ id: "other", projectId: "ev" }), homes)).toBe(false);
    expect(batchReady(task, null, homes)).toBe(false);
  });

  it("moves to Waiting on or Someday only when that project exists, and only for tasks", () => {
    expect(batchReady(task, s({ outcome: "waiting" }), homes)).toBe(true);
    expect(batchReady(task, s({ outcome: "someday" }), {})).toBe(false);
    expect(batchReady(email, s({ id: "e1", outcome: "someday" }), homes)).toBe(false);
  });

  it("files an email only to a label, and lets Done through", () => {
    expect(batchReady(email, s({ id: "e1", outcome: "file", label: "Reference" }), homes)).toBe(true);
    expect(batchReady(email, s({ id: "e1", outcome: "file" }), homes)).toBe(false);
    expect(batchReady(task, s({ outcome: "done" }), homes)).toBe(true);
  });
});

describe("row text", () => {
  it("reads times and dates short", () => {
    expect(shortTime("15:00")).toBe("3pm");
    expect(shortTime("09:30")).toBe("9:30am");
    expect(shortTime("00:00")).toBe("12am");
    expect(shortDate(TODAY, TODAY)).toBe("Today");
    expect(shortDate("2026-12-06", TODAY)).toBe("Tomorrow");
    expect(shortDate("2026-12-10", TODAY)).toBe("Thu, Dec 10");
  });

  it("names the outcome, project and time", () => {
    expect(suggestionLine(s({ projectId: "ev", date: "2026-12-06" }), projects, TODAY)).toBe("Task · Evergreen · Tomorrow");
    expect(suggestionLine(s({ outcome: "event", date: "2026-12-10", start: "15:00" }), projects, TODAY)).toBe("Event · Thu, Dec 10 3pm");
    expect(suggestionLine(s({ outcome: "file", label: "Jobs" }), projects, TODAY)).toBe("File to Jobs");
  });
});

describe("nextAfter", () => {
  it("goes to the next row, else the one before, else none", () => {
    expect(nextAfter(["a", "b", "c"], "b")).toBe("c");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(["a", "b"], "zz")).toBe("a");
  });
});
