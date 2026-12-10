import { describe, expect, it } from "vitest";
import { blankSuggestion, type ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem } from "@/lib/types";
import { batchReady, clashWith, extrasNote, findHomes, nextAfter, planTaskEdit, planWaiting, shortDate, shortTime, suggestionLine } from "./clarify-batch";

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
const s = (over: Partial<ClarifySuggestion>): ClarifySuggestion => blankSuggestion(over.id ?? "t1", { outcome: "task", title: "Send Evie the numbers", ...over });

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

  it("keeps a note in Notion only with a type, never by a Gmail label", () => {
    const note: ClarifyItem = { kind: "note", id: "n1", title: "idea", addedAt: 0 };
    expect(batchReady(note, s({ id: "n1", outcome: "file", notion: { type: "Idea", projectId: null, projectName: null } }), homes)).toBe(true);
    expect(batchReady(note, s({ id: "n1", outcome: "file", label: "Reference" }), homes)).toBe(false);
    expect(batchReady(note, s({ id: "n1", outcome: "done" }), homes)).toBe(true);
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
    expect(suggestionLine(s({ outcome: "file", notion: { type: "Idea", projectId: "x", projectName: "Puente" } }), projects, TODAY)).toBe("Keep in Notion · Idea · Puente");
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

describe("clashWith", () => {
  const slots = [
    { name: "Standup", start: 15, end: 15.5 },
    { name: "1:1", start: 15.5, end: 16 },
    { name: "Lunch", start: 12, end: 13 },
  ];
  it("names the first overlap and counts the rest", () => {
    expect(clashWith(slots, "15:00", "16:00")).toBe("Standup 3–3:30pm and 1 more");
    expect(clashWith(slots, "11:30", "12:15")).toBe("Lunch 12–1pm");
  });
  it("ignores touching ends and bad times", () => {
    expect(clashWith(slots, "13:00", "15:00")).toBeNull();
    expect(clashWith(slots, "16:00", "15:00")).toBeNull();
    expect(clashWith([], "09:00", "10:00")).toBeNull();
  });
});

describe("planTaskEdit", () => {
  const item = { title: "passport??", detail: "old notes", dueDate: undefined, priority: 4 as const, labels: ["errand"], durationMinutes: undefined, deadline: undefined };
  it("writes the section in place of the project, adds labels, and undoes exactly", () => {
    const { patch, undo } = planTaskEdit(
      item,
      { title: " Fill in the form ", projectId: "home", sectionId: "admin", priority: 2, due: "2026-12-07", deadline: "2027-01-04", labels: ["computer", "errand"], duration: 45 },
      "inbox",
    );
    expect(patch).toEqual({ content: "Fill in the form", sectionId: "admin", todoistPriority: 2, due: "2026-12-07", deadline: "2027-01-04", labels: ["errand", "computer"], durationMinutes: 45 });
    expect(undo).toEqual({ content: "passport??", projectId: "inbox", todoistPriority: 4, due: null, deadline: null, labels: ["errand"], durationMinutes: null });
  });
  it("leaves untouched fields out of both writes", () => {
    const { patch, undo } = planTaskEdit(item, { title: "x", projectId: "home", priority: 4, labels: ["errand"] }, "inbox");
    expect(patch).toEqual({ content: "x", projectId: "home", todoistPriority: 4 });
    expect(undo).toEqual({ content: "passport??", projectId: "inbox", todoistPriority: 4 });
  });
});

describe("planWaiting", () => {
  it("notes who and since when, and dates the follow-up", () => {
    const { patch, undo } = planWaiting({ detail: "radiator rattles", dueDate: undefined }, "wo", { who: "the landlord", followUp: "2026-12-08" }, TODAY, "inbox");
    expect(patch).toEqual({ projectId: "wo", description: "Waiting on the landlord since 2026-12-05\nradiator rattles", due: "2026-12-08" });
    expect(undo).toEqual({ projectId: "inbox", description: "radiator rattles", due: null });
  });
  it("just moves it when nothing more is known", () => {
    expect(planWaiting({}, "wo", null, TODAY, "inbox")).toEqual({ patch: { projectId: "wo" }, undo: { projectId: "inbox" } });
  });

  it("renames to the waiting title, and undo restores the old name", () => {
    const { patch, undo } = planWaiting({ title: "joyce access", detail: "" }, "wo", null, TODAY, "inbox", "I'm waiting on Joyce to grant me access");
    expect(patch).toEqual({ projectId: "wo", content: "I'm waiting on Joyce to grant me access" });
    expect(undo).toEqual({ projectId: "inbox", content: "joyce access" });
    expect(planWaiting({ title: "same" }, "wo", null, TODAY, "inbox", " same ").patch).toEqual({ projectId: "wo" });
  });
});

describe("richer row lines", () => {
  it("shows section, duration, labels, calendar, a clash and who it's waiting on", () => {
    const sections = [{ id: "ops", name: "Ops", projectId: "ev" }];
    expect(suggestionLine(s({ projectId: "ev", sectionId: "ops", duration: 30, taskLabels: ["phone"] }), projects, TODAY, { sections })).toBe("Task · Evergreen / Ops · 30m · @phone");
    expect(suggestionLine(s({ outcome: "event", date: "2026-12-06", start: "15:00", calendarId: "lab", clash: "Standup" }), projects, TODAY, { calendars: [{ id: "lab", label: "Lab" }] })).toBe(
      "Event · Tomorrow 3pm · Lab · clashes",
    );
    expect(suggestionLine(s({ outcome: "waiting", waiting: { who: "Dana", followUp: "2026-12-06" } }), projects, TODAY)).toBe("Waiting on Dana · check Tomorrow");
  });
  it("won't batch an event that clashes", () => {
    expect(batchReady(email, s({ id: "e1", outcome: "event", date: "2026-12-06", start: "15:00", end: "16:00", clash: "Standup 3–3:30pm" }), homes)).toBe(false);
  });
});

describe("extras", () => {
  const x = (over: object) => ({ outcome: "task" as const, title: "Draft figures", projectId: "ev", date: null, start: null, end: null, priority: 4 as const, clash: null, ...over });
  it("notes them on the row", () => {
    expect(extrasNote(s({}))).toBe("");
    expect(extrasNote(s({ also: [x({ outcome: "event" })] }))).toBe("+1 event");
    expect(extrasNote(s({ also: [x({}), x({ title: "b" })] }))).toBe("+2 more");
  });
  it("batches only when every extra is ready too", () => {
    expect(batchReady(task, s({ projectId: "ev", also: [x({})] }), homes)).toBe(true);
    expect(batchReady(task, s({ projectId: "ev", also: [x({ projectId: null })] }), homes)).toBe(false);
    expect(batchReady(task, s({ projectId: "ev", also: [x({ outcome: "event", clash: "Standup" })] }), homes)).toBe(false);
  });
});
