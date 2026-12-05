import { describe, expect, it } from "vitest";
import type { Message } from "../messages";
import { newTaskArgs, sourceLine, taskEditArgs, taskId, taskSummary } from "./task-args";

const msg: Message = {
  key: "work:abc",
  channel: "work",
  sourceId: "abc",
  from: "Sam Lee",
  where: "Client\n walkthrough",
  text: "Does Thursday work?",
  age: "3h",
  urgency: 1,
  url: "https://mail.google.com/mail/#all/abc",
};

describe("newTaskArgs", () => {
  it("maps P1–P4 and trims the text", () => {
    expect(newTaskArgs({ content: "  Send deck ", priority: "p1", dueDate: "2026-12-05" })).toEqual({
      content: "Send deck",
      dueDate: "2026-12-05",
      todoistPriority: 1,
    });
  });

  it("puts a message's sender, subject and link under the notes", () => {
    const t = newTaskArgs({ content: "Reply to Sam", description: "Say yes" }, msg);
    expect(t.description).toBe('Say yes\n\nFrom Work mail: Sam Lee, "Client walkthrough"\nhttps://mail.google.com/mail/#all/abc');
    expect(sourceLine({ ...msg, url: undefined })).toBe('From Work mail: Sam Lee, "Client walkthrough"');
  });

  it("refuses what the task routes refuse, and unknown arguments", () => {
    expect(() => newTaskArgs({})).toThrow("content is required");
    expect(() => newTaskArgs({ content: "x", priority: "high" })).toThrow("priority must be P1");
    expect(() => newTaskArgs({ content: "x", dueDate: "tomorrow" })).toThrow("dueDate must be YYYY-MM-DD");
    expect(() => newTaskArgs({ content: "x", durationMinutes: 0 })).toThrow("durationMinutes must be 1–1440");
    expect(() => newTaskArgs({ content: "x", labels: "work" })).toThrow("labels must be");
    expect(() => newTaskArgs({ content: "x", parentId: "1" })).toThrow("Unknown argument: parentId");
    expect(() => newTaskArgs({ content: "x".repeat(501) })).toThrow("content is too long");
  });
});

describe("taskEditArgs", () => {
  it("keeps only the fields given", () => {
    expect(taskEditArgs({ id: "123", date: "2026-12-06", priority: "P2" })).toEqual({ id: "123", edit: { date: "2026-12-06", todoistPriority: 2 } });
    expect(taskEditArgs({ id: "123", due: null })).toEqual({ id: "123", edit: { due: null } });
  });

  it("refuses a bad id, an empty edit, both due and date, and bad values", () => {
    expect(() => taskEditArgs({ id: "../x", content: "a" })).toThrow("id must be a Todoist task id");
    expect(() => taskEditArgs({ id: "123" })).toThrow("Nothing to change");
    expect(() => taskEditArgs({ id: "123", due: "fri", date: "2026-12-06" })).toThrow("not both");
    expect(() => taskEditArgs({ id: "123", content: "  " })).toThrow("content must be non-empty text");
    expect(() => taskEditArgs({ id: "123", deadline: "soon" })).toThrow("deadline must be YYYY-MM-DD");
    expect(() => taskEditArgs({ id: "123", sectionId: "s" })).toThrow("Unknown argument: sectionId");
  });

  it("checks ids on their own too", () => {
    expect(taskId("6Xh9ab")).toBe("6Xh9ab");
    expect(() => taskId(12)).toThrow();
  });
});

describe("taskSummary", () => {
  it("keeps only id, text, due and link", () => {
    expect(taskSummary({ id: "1", content: "A", due: { string: "tomorrow", date: "2026-12-05" }, url: "u", user_id: "secret" })).toEqual({
      id: "1",
      content: "A",
      due: "tomorrow",
      url: "u",
    });
    expect(taskSummary(null)).toEqual({});
  });
});
