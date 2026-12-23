import { describe, expect, it } from "vitest";
import { findHomes } from "@/lib/clarify-batch";
import { blankSuggestion, type ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem } from "@/lib/types";
import { acceptLabel, answerDate, blocker, choiceSummary, describeSuggestion, feedbackItem, keepEdited, localAnswer, rowStatus, rowSummary, sourceFate, sourceName, titleFor } from "./clarify-view";

const TODAY = "2026-12-05";
const projects = [
  { id: "in", name: "Inbox", inbox: true },
  { id: "ev", name: "Evergreen" },
  { id: "wo", name: "Waiting on" },
  { id: "sd", name: "Someday" },
];
const homes = findHomes(projects);
const ctx = { projects, todayIso: TODAY, sections: [{ id: "se", name: "Ops", projectId: "ev" }], calendars: [{ id: "main", label: "Personal" }, { id: "lab", label: "Lab" }] };
const task: ClarifyItem = { kind: "task", id: "t1", title: "evie thing", addedAt: 0 };
const email: ClarifyItem = { kind: "email", id: "e1", messageId: "m1", title: "Lab", addedAt: 0 };
const work: ClarifyItem = { ...email, account: "work" };
const note: ClarifyItem = { kind: "note", id: "n1", title: "idea", addedAt: 0 };
const s = (over: Partial<ClarifySuggestion>): ClarifySuggestion => blankSuggestion(over.id ?? "t1", { outcome: "task", title: "Send Evie the numbers", ...over });

describe("sourceName", () => {
  it("names where the item lives", () => {
    expect(sourceName(task)).toBe("Todoist Inbox");
    expect(sourceName(email)).toBe("Email");
    expect(sourceName(work)).toBe("Work email");
    expect(sourceName(note)).toBe("Notion note");
  });
});

describe("sourceFate", () => {
  it("says what happens to the original", () => {
    expect(sourceFate(task, "task")).toMatch(/in place/);
    expect(sourceFate(task, "event")).toMatch(/Completes/);
    expect(sourceFate(email, "task")).toMatch(/to-do label/);
    expect(sourceFate(note, "file")).toMatch(/Sorted/);
    expect(sourceFate(email, "trash")).toMatch(/Archives.*never deleted/);
    expect(sourceFate(work, "trash")).toMatch(/Archives/);
    expect(sourceFate(task, "trash")).toMatch(/Deletes/);
    expect(sourceFate(email, "reply")).toMatch(/nothing is sent/);
  });
});

describe("describeSuggestion", () => {
  it("spells out a task", () => {
    const v = describeSuggestion(email, s({ id: "e1", projectId: "ev", sectionId: "se", date: "2026-12-06", start: "15:00", priority: 2, duration: 30, taskLabels: ["phone"] }), ctx);
    expect(v.headline).toBe("Make it a task");
    expect(v.title).toBe("Send Evie the numbers");
    expect(v.details).toEqual(["Evergreen / Ops", "Do Tomorrow, 3pm", "Priority 2", "Takes 30 min", "@phone"]);
  });

  it("says when a task has no project yet", () => {
    expect(describeSuggestion(task, s({}), ctx).details).toEqual(["No project yet"]);
  });

  it("spells out an event with its calendar and extras", () => {
    const v = describeSuggestion(
      email,
      s({ id: "e1", outcome: "event", title: "Lab meeting", date: "2026-12-13", start: "15:00", end: "16:00", calendarId: "lab", also: [{ outcome: "task", title: "Draft figures", projectId: "ev", date: null, start: null, end: null, priority: 4, clash: null }] }),
      ctx,
    );
    expect(v.headline).toBe("Put it on the calendar");
    expect(v.details).toEqual(["Sun, Dec 13, 3pm–4pm", "On Lab"]);
    expect(v.extras).toEqual(["Task: Draft figures (Evergreen)"]);
  });

  it("names the main calendar when none is picked", () => {
    expect(describeSuggestion(email, s({ outcome: "event", date: TODAY, start: "09:00", end: "10:00" }), ctx).details).toEqual(["Today, 9am–10am", "On Personal"]);
  });

  it("words the quick outcomes", () => {
    expect(describeSuggestion(task, s({ outcome: "waiting", waiting: { who: "the landlord", followUp: "2026-12-08" } }), ctx)).toMatchObject({ headline: "Waiting on the landlord", details: ["Check back Tue, Dec 8"] });
    expect(describeSuggestion(note, s({ outcome: "file", notion: { type: "Idea", projectId: "p", projectName: "Evergreen" } }), ctx)).toMatchObject({ headline: "Keep it in Notion as Idea", details: ["Evergreen"] });
    expect(describeSuggestion(email, s({ outcome: "file", label: "Receipts" }), ctx).headline).toBe("File it under Receipts");
    expect(describeSuggestion(email, s({ outcome: "done" }), ctx).headline).toBe("It's already done");
    expect(describeSuggestion(task, s({ outcome: "someday" }), ctx).headline).toBe("Someday, maybe");
  });
});

describe("acceptLabel", () => {
  it("names the click", () => {
    expect(acceptLabel(task, { outcome: "task", notion: null })).toBe("Save task");
    expect(acceptLabel(email, { outcome: "task", notion: null })).toBe("Add task");
    expect(acceptLabel(email, { outcome: "event", notion: null })).toBe("Add to calendar");
    expect(acceptLabel(task, { outcome: "trash", notion: null })).toBe("Delete it…");
    expect(acceptLabel(work, { outcome: "trash", notion: null })).toBe("Archive it");
    expect(acceptLabel(email, { outcome: "trash", notion: null })).toBe("Archive it");
    expect(acceptLabel(note, { outcome: "file", notion: { type: "Idea", projectId: null, projectName: null } })).toBe("Keep in Notion");
  });
});

describe("blocker", () => {
  it("lets a complete suggestion through", () => {
    expect(blocker(task, s({ projectId: "ev" }), homes, false)).toBeNull();
    expect(blocker(email, s({ outcome: "event", date: TODAY, start: "09:00", end: "10:00" }), homes, false)).toBeNull();
    expect(blocker(task, s({ outcome: "waiting" }), homes, false)).toBeNull();
    expect(blocker(email, s({ outcome: "done" }), homes, false)).toBeNull();
  });

  it("says what's missing", () => {
    expect(blocker(task, s({}), homes, false)).toBe("Pick a project first.");
    expect(blocker(email, s({ outcome: "event", date: TODAY, start: "09:00" }), homes, false)).toBe("It needs a date and time.");
    expect(blocker(email, s({ outcome: "event", date: TODAY, start: "09:00", end: "08:00" }), homes, false)).toMatch(/before the start/);
    expect(blocker(task, s({ outcome: "someday" }), {}, false)).toMatch(/Someday/);
    expect(blocker(email, s({ outcome: "waiting" }), homes, false)).toMatch(/Only Inbox tasks/);
    expect(blocker(email, s({ outcome: "reply" }), homes, false)).toMatch(/personal email/);
    expect(blocker(email, s({ outcome: "reply" }), homes, true)).toBeNull();
    expect(blocker(email, s({ outcome: "file" }), homes, false)).toBe("Pick a label first.");
  });
});

describe("rowStatus", () => {
  const base = { suggesting: true, aiFailed: false, asking: false, ready: false, ctx };
  it("reads the state in plain words", () => {
    expect(rowStatus({ ...base, suggesting: false, suggestion: undefined })).toEqual({ text: "", tone: "" });
    expect(rowStatus({ ...base, suggestion: undefined })).toEqual({ text: "Reading…", tone: "wait" });
    expect(rowStatus({ ...base, suggestion: undefined, aiFailed: true })).toEqual({ text: "No suggestion", tone: "none" });
    expect(rowStatus({ ...base, suggestion: null })).toEqual({ text: "No suggestion", tone: "none" });
    expect(rowStatus({ ...base, suggestion: s({}), asking: true }).tone).toBe("wait");
    expect(rowStatus({ ...base, suggestion: s({ ask: { question: "Which?", choices: ["A", "B"] } }) })).toEqual({ text: "Needs your answer", tone: "ask" });
  });

  it("marks ready rows apart from ones that need a look", () => {
    expect(rowStatus({ ...base, suggestion: s({ projectId: "ev" }), ready: true })).toEqual({ text: "Task in Evergreen", tone: "ready" });
    expect(rowStatus({ ...base, suggestion: s({}) })).toEqual({ text: "Task, needs a project", tone: "look" });
    const extra = { outcome: "task" as const, title: "x", projectId: null, date: null, start: null, end: null, priority: 4 as const, clash: null };
    expect(rowStatus({ ...base, suggestion: s({ outcome: "event", date: TODAY, start: "15:00", also: [extra] }) }).text).toBe("Event Today, 3pm + 1 more");
  });
});

describe("rowSummary", () => {
  it("keeps each outcome to a few words", () => {
    expect(rowSummary(s({ outcome: "file", notion: { type: "Idea", projectId: null, projectName: null } }), ctx)).toBe("Notion: Idea");
    expect(rowSummary(s({ outcome: "file", label: "Receipts" }), ctx)).toBe("File under Receipts");
    expect(rowSummary(s({ outcome: "trash" }), ctx)).toBe("Let it go");
    expect(rowSummary(s({ outcome: "trash" }), ctx, "email")).toBe("Archive");
  });
});

describe("choiceSummary", () => {
  it("reads like the suggestion when it was kept, and differently when changed", () => {
    const sug = s({ outcome: "file", label: "Jobs" });
    expect(choiceSummary(sug, { outcome: "file", label: "Jobs" }, ctx, "email")).toBe(rowSummary(sug, ctx, "email"));
    expect(choiceSummary(sug, { outcome: "file", label: "Receipts" }, ctx, "email")).toBe("File under Receipts");
    expect(choiceSummary(sug, { outcome: "trash" }, ctx, "email")).toBe("Archive");
    expect(choiceSummary(sug, { outcome: "done" }, ctx, "email")).toBe("Already done");
  });
  it("names the project a task went to", () => {
    const sug = s({ outcome: "task", projectId: projects[0].id });
    expect(choiceSummary(sug, { outcome: "task", projectId: projects[0].id }, ctx)).toBe(rowSummary(sug, ctx));
    expect(choiceSummary(sug, { outcome: "task", projectId: null }, ctx)).toBe("Task, needs a project");
  });
});

describe("feedbackItem", () => {
  it("names the source and what it was, briefly", () => {
    expect(feedbackItem({ kind: "email", title: "Background   check", from: "HireRight" })).toBe("Email from HireRight: Background check");
    expect(feedbackItem({ kind: "task", title: "x".repeat(300) })).toHaveLength("Todoist Inbox: ".length + 100);
  });
});

describe("titleFor", () => {
  const s = { outcome: "reply" as const, title: "Reply to Dana about Thursday", taskTitle: "Tell Dana whether Thursday 2pm works" };
  it("uses the task title when a non-task suggestion becomes a task", () => {
    expect(titleFor("task", s)).toBe("Tell Dana whether Thursday 2pm works");
    expect(titleFor("task", { ...s, outcome: "event", title: "Lab meeting", taskTitle: "Bring draft figures to the lab meeting" })).toBe("Bring draft figures to the lab meeting");
  });
  it("keeps the suggestion's own title otherwise", () => {
    expect(titleFor("event", { ...s, outcome: "event", title: "Lab meeting" })).toBe("Lab meeting");
    expect(titleFor("task", { outcome: "task", title: "Do problem set 6", taskTitle: "Do PS6" })).toBe("Do problem set 6");
    expect(titleFor("task", { ...s, taskTitle: "" })).toBe("Reply to Dana about Thursday");
  });
});

describe("keepEdited", () => {
  it("fills only fields the person hasn't changed", () => {
    const current = { due: "fri", priority: 1, projectId: "", deadline: "" };
    const next = keepEdited(current, { due: "2026-12-26", priority: 3, projectId: "p1" }, new Set(["due", "priority"]));
    expect(next).toEqual({ due: "fri", priority: 1, projectId: "p1", deadline: "" });
  });
  it("skips fields the suggestion leaves out", () => {
    expect(keepEdited({ a: 1, b: 2 }, { a: undefined, b: 5 }, new Set())).toEqual({ a: 1, b: 5 });
  });
});

describe("local answers", () => {
  const projects = [
    { id: "in", name: "Inbox", inbox: true },
    { id: "sch", name: "School" },
    { id: "home", name: "Home" },
  ];
  const sections = [{ id: "adm", name: "Admin", projectId: "home" }];
  const ctx = { projects, sections, todayIso: "2026-12-23" }; // a Wednesday
  const task = blankSuggestion("t1", { outcome: "task", title: "Send Evie the numbers", ask: { question: "Which project?", choices: ["School", "Home"] } });

  it("applies a tapped project or section without asking the model again", () => {
    expect(localAnswer("School", task, ctx)).toMatchObject({ projectId: "sch", sectionId: null, ask: null });
    expect(localAnswer("home / admin", task, ctx)).toMatchObject({ projectId: "home", sectionId: "adm" });
    expect(localAnswer("Inbox", task, ctx)).toBeNull();
  });

  it("applies a plain date, and leaves anything else to the model", () => {
    expect(localAnswer("Tomorrow", task, ctx)).toMatchObject({ date: "2026-12-24", ask: null });
    expect(localAnswer("Friday", task, ctx)?.date).toBe("2026-12-25");
    expect(localAnswer("Wednesday", task, ctx)?.date).toBe("2026-12-30");
    expect(localAnswer("next week", task, ctx)?.date).toBe("2026-12-28");
    expect(localAnswer("it's for the grant", task, ctx)).toBeNull();
    expect(localAnswer("School", { ...task, outcome: "waiting" }, ctx)).toBeNull();
  });

  it("reads dates the way people answer", () => {
    expect(answerDate("by Monday", "2026-12-23")).toBe("2026-12-28");
    expect(answerDate("2027-01-04", "2026-12-23")).toBe("2027-01-04");
    expect(answerDate("soon", "2026-12-23")).toBeNull();
  });
});
