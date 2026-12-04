import { describe, expect, it } from "vitest";
import { attachTriage, fromReplies, type Message } from "./messages";

const row = (over: Partial<Message>): Message => ({ key: "work:a1", channel: "work", sourceId: "a1", from: "Sam", where: "Hi", text: "t", age: "1h", urgency: 2, ...over });

describe("fromReplies", () => {
  it("shows the email's own preview, the inbox label only without one", () => {
    const [withSnippet, without] = fromReplies([
      { id: "p1", from: "A", subject: "S", age: "1d", note: "Action needed", snippet: "Please confirm your start date by Friday.", urgency: 1 },
      { id: "p2", from: "B", subject: "S", age: "1d", note: "FYI", urgency: 3 },
    ]);
    expect(withSnippet.text).toBe("Please confirm your start date by Friday.");
    expect(without.text).toBe("FYI");
  });

  it("carries the Gmail thread for whole-conversation archive", () => {
    const [a, b] = fromReplies([
      { id: "p1", threadId: "t1", from: "A", subject: "S", age: "1d", note: "FYI", urgency: 3 },
      { id: "p2", from: "B", subject: "S", age: "1d", note: "FYI", urgency: 3 },
    ]);
    expect(a.threadId).toBe("t1");
    expect(b).not.toHaveProperty("threadId");
  });
});

describe("attachTriage", () => {
  it("matches personal mail by message id and other channels by key", () => {
    const out = attachTriage(
      [row({ key: "personal:p1", channel: "personal", sourceId: "p1" }), row({})],
      {
        p1: { id: "p1", action: "reply", reason: "asks a question", summary: "Start date" },
        "work:a1": { id: "work:a1", action: "task", reason: "needs work", summary: "Handoff doc" },
      },
    );
    expect(out.map((m) => m.suggestion)).toEqual([
      { action: "reply", reason: "asks a question", summary: "Start date" },
      { action: "task", reason: "needs work", summary: "Handoff doc" },
    ]);
  });

  it("maps file and trash to the row's way to clear it", () => {
    const t = { id: "x", action: "trash" as const, reason: "notification", summary: "An alert" };
    expect(attachTriage([row({})], { "work:a1": t })[0].suggestion?.action).toBe("archive");
    expect(attachTriage([row({ key: "slack:D1:1", channel: "slack" })], { "slack:D1:1": t })[0].suggestion?.action).toBe("read");
    expect(attachTriage([row({})], { "work:a1": { ...t, action: "leave" } })[0].suggestion?.action).toBe("leave");
  });

  it("leaves sample rows and untriaged rows alone", () => {
    const sample = row({ preview: true, suggestion: { action: "reply", reason: "r" } });
    expect(attachTriage([sample, row({ key: "work:zz" })], {})).toEqual([sample, row({ key: "work:zz" })]);
  });
});
