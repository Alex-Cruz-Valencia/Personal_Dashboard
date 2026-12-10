import { describe, expect, it } from "vitest";
import { classifyError } from "@/lib/source-issues";
import { labelNames } from "@/lib/composio/parse";
import { MissingLabelError, missingLabelText, similarLabel } from "@/lib/todo-label";

describe("similarLabel", () => {
  it("finds the same word with different @, case or dashes", () => {
    expect(similarLabel(["Receipts", "@ToDo", "Travel"], "@@TO-DO")).toBe("@ToDo");
    expect(similarLabel(["to do"], "@@TO-DO")).toBe("to do");
  });
  it("finds nothing when no label is close", () => {
    expect(similarLabel(["Receipts", "Todos"], "@@TO-DO")).toBeNull();
    expect(similarLabel([], "@@TO-DO")).toBeNull();
    expect(similarLabel(["@@"], "@@")).toBeNull();
  });
  it("doesn't offer the exact name, which would have matched", () => {
    expect(similarLabel(["@@to-do"], "@@TO-DO")).toBeNull();
  });
});

describe("missingLabelText", () => {
  it("names the close label and the setting to change", () => {
    const t = missingLabelText({ label: "@@TO-DO", where: "work mail", setting: "COMPOSIO_WORK_TODO_LABEL", similar: "@ToDo" });
    expect(t.reason).toBe('there\'s no label named "@@TO-DO" in work mail');
    expect(t.fix).toBe('It has "@ToDo": set COMPOSIO_WORK_TODO_LABEL=@ToDo to use that one.');
  });
  it("says to create the label when nothing is close", () => {
    const t = missingLabelText({ label: "@@TO-DO", where: "school mail", setting: "COMPOSIO_SCHOOL_TODO_LABEL", similar: null });
    expect(t.fix).toMatch(/^Create a label named "@@TO-DO" there, or set COMPOSIO_SCHOOL_TODO_LABEL/);
  });
});

describe("classifyError with a missing label", () => {
  it("becomes an issue with the reason and fix, not a generic failure", () => {
    const issue = classifyError("composio", "Work emails labeled @@TO-DO", new MissingLabelError("@@TO-DO", "work mail", "COMPOSIO_WORK_TODO_LABEL", "@ToDo"));
    expect(issue).toEqual({
      service: "composio",
      kind: "error",
      what: "Work emails labeled @@TO-DO",
      reason: 'there\'s no label named "@@TO-DO" in work mail',
      fix: { text: 'It has "@ToDo": set COMPOSIO_WORK_TODO_LABEL=@ToDo to use that one.' },
    });
  });
});

describe("labelNames", () => {
  it("reads names from a GMAIL_LIST_LABELS answer and skips junk", () => {
    expect(labelNames({ labels: [{ id: "1", name: "INBOX" }, { id: "2" }, { name: 5 }, { name: "@ToDo" }] })).toEqual(["INBOX", "@ToDo"]);
    expect(labelNames(null)).toEqual([]);
    expect(labelNames({})).toEqual([]);
  });
});
