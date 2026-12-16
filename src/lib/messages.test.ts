import { describe, expect, it } from "vitest";
import { attachTriage, clearSummary, fromReplies, readChannels, sortByUrgency, sortMessages, triageVerdict, type Message } from "./messages";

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

  it("screens AI lines again against what the row shows", () => {
    const out = attachTriage(
      [row({ text: "Your package is on its way." }), row({ key: "work:a2", sourceId: "a2", where: "Deck", text: "Can you look at the deck before Friday?" })],
      {
        "work:a1": { id: "work:a1", action: "archive", reason: "Call 1-800-555-0199 now", summary: "Warning: your account is locked" },
        "work:a2": { id: "work:a2", action: "task", reason: "Needs a review.", summary: "Can you look at the deck before Friday" },
      },
    );
    expect(out.map((m) => m.suggestion)).toEqual([
      { action: "archive", reason: "" },
      { action: "task", reason: "Needs a review." },
    ]);
  });

  it("maps file and trash to the row's way to clear it", () => {
    const t = { id: "x", action: "archive" as const, reason: "notification", summary: "An alert" };
    expect(attachTriage([row({})], { "work:a1": t })[0].suggestion?.action).toBe("archive");
    expect(attachTriage([row({ key: "slack:D1:1", channel: "slack" })], { "slack:D1:1": t })[0].suggestion?.action).toBe("read");
    expect(attachTriage([row({})], { "work:a1": { ...t, action: "leave" } })[0].suggestion?.action).toBe("leave");
  });

  it("leaves sample rows and untriaged rows alone", () => {
    const sample = row({ preview: true, suggestion: { action: "reply", reason: "r" } });
    expect(attachTriage([sample, row({ key: "work:zz" })], {})).toEqual([sample, row({ key: "work:zz" })]);
  });
});

describe("sortMessages", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const row = (key: string, rest: Partial<Message>): Message => ({ key, channel: "personal", sourceId: key, from: "x", where: "x", text: "x", age: "", urgency: 3, ...rest });

  it("lists newest first, like an inbox, whatever the urgency", () => {
    const sorted = sortMessages(
      [
        row("old-urgent", { at: now - 3 * 3_600_000, urgency: 1 }),
        row("new-promo", { at: now - 60_000, urgency: 3, bulk: true }),
        row("mid", { at: now - 3_600_000, urgency: 2 }),
      ],
      now,
    );
    expect(sorted.map((m) => m.key)).toEqual(["new-promo", "mid", "old-urgent"]);
  });

  it("falls back to the age label for a source with no timestamp", () => {
    const sorted = sortMessages([row("two-hours", { age: "2h" }), row("ten-min", { at: now - 10 * 60_000 }), row("unknown", { age: "?" })], now);
    expect(sorted.map((m) => m.key)).toEqual(["ten-min", "two-hours", "unknown"]);
  });

  it("keeps urgency first for picking what to act on", () => {
    const sorted = sortByUrgency([row("new", { at: now - 60_000, urgency: 3 }), row("urgent", { at: now - 3_600_000, urgency: 1 })], now);
    expect(sorted.map((m) => m.key)).toEqual(["urgent", "new"]);
  });
});

describe("fromReplies timing and bulk", () => {
  it("carries the arrival time and the bulk flag onto the row", () => {
    const [promo, person] = fromReplies([
      { id: "a", from: "Shop", subject: "Sale", age: "1h", note: "Unread", urgency: 3, at: 1000, bulk: true },
      { id: "b", from: "Sam", subject: "Hi", age: "2h", note: "Unread", urgency: 3, at: 500 },
    ]);
    expect(promo).toMatchObject({ at: 1000, bulk: true });
    expect(person.at).toBe(500);
    expect(person).not.toHaveProperty("bulk");
  });
});

describe("triageVerdict", () => {
  const r = { channel: "personal" as const, from: "Ana", where: "Lunch Friday?", preview: false };
  it("counts a suggestion taken as kept", () => {
    expect(triageVerdict({ ...r, suggestion: { action: "archive", reason: "" } }, "archive")).toEqual({ kept: true });
  });
  it("names a different action as a correction", () => {
    expect(triageVerdict({ ...r, suggestion: { action: "archive", reason: "" } }, "task")).toEqual({
      item: "Personal mail from Ana: Lunch Friday?",
      suggested: "Archive",
      chosen: "Make task",
    });
    expect(triageVerdict({ ...r, suggestion: { action: "leave", reason: "" } }, "reply")).toMatchObject({ suggested: "Leave it", chosen: "Reply" });
  });
  it("judges nothing without a suggestion, on sample rows, or for Later", () => {
    expect(triageVerdict(r, "archive")).toBeNull();
    expect(triageVerdict({ ...r, preview: true, suggestion: { action: "archive", reason: "" } }, "task")).toBeNull();
    expect(triageVerdict({ ...r, suggestion: { action: "archive", reason: "" } }, "later")).toBeNull();
  });
});

describe("readChannels", () => {
  it("keeps only channels that were read, in the fixed order", () => {
    expect(readChannels({ personal: true, slack: true, work: false })).toEqual(["slack", "personal"]);
    expect(readChannels({})).toEqual([]);
  });
});

describe("clearSummary", () => {
  it("names every empty channel", () => {
    expect(clearSummary(["slack", "work", "school", "personal"])).toBe(
      "Nothing waiting in Slack, work mail, school mail or personal mail.",
    );
    expect(clearSummary(["work", "slack"])).toBe("Nothing waiting in Slack or work mail.");
    expect(clearSummary(["personal"])).toBe("Nothing waiting in personal mail.");
  });
  it("still reads when no channel is known", () => {
    expect(clearSummary([])).toBe("Nothing waiting on you.");
  });
});
