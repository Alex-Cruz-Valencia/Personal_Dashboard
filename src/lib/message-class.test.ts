import { describe, expect, it } from "vitest";
import { classifyMessage, groupByClass } from "./message-class";

describe("classifyMessage: personal Gmail (metadata headers)", () => {
  const person = { From: '"Sam Lee" <sam@example.com>', Subject: "Lunch Thursday?" };

  it("a person's mail is People", () => {
    expect(classifyMessage(person, ["INBOX", "UNREAD", "CATEGORY_PERSONAL"], "gmail")).toBe("people");
  });

  it("a List-Unsubscribe header is Updates", () => {
    const h = { From: "Studio <news@studio.example>", "List-Unsubscribe": "<mailto:u@studio.example>" };
    expect(classifyMessage(h, ["INBOX", "CATEGORY_PERSONAL"], "gmail")).toBe("updates");
  });

  it("Precedence: bulk or list is Updates; header names match in any case", () => {
    expect(classifyMessage({ from: "a@b.example", precedence: "bulk" }, ["INBOX"], "gmail")).toBe("updates");
    expect(classifyMessage({ FROM: "a@b.example", PRECEDENCE: "list" }, ["INBOX"], "gmail")).toBe("updates");
    expect(classifyMessage({ from: "a@b.example", precedence: "first-class" }, ["INBOX"], "gmail")).toBe("people");
  });

  it("Gmail marking it Important keeps list mail with People", () => {
    const h = { From: "Pat <pat@club.example>", "List-Unsubscribe": "<https://club.example/u>" };
    expect(classifyMessage(h, ["INBOX", "IMPORTANT"], "gmail")).toBe("people");
  });

  it("Gmail's Updates and Forums categories are Updates", () => {
    expect(classifyMessage(person, ["INBOX", "CATEGORY_UPDATES"], "gmail")).toBe("updates");
    expect(classifyMessage(person, ["INBOX", "CATEGORY_FORUMS", "IMPORTANT"], "gmail")).toBe("updates");
  });

  it("automated senders are Updates", () => {
    for (const from of [
      "GitHub <notifications@github.com>",
      "no-reply@accounts.example.com",
      "Shop <noreply+42@shop.example>",
      "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
      "vercel[bot] <bot@vercel.example>",
    ]) {
      expect(classifyMessage({ From: from }, ["INBOX", "IMPORTANT"], "gmail"), from).toBe("updates");
    }
  });

  it("a person whose name merely contains those words is People", () => {
    expect(classifyMessage({ From: "Noreen Replyson <noreen@example.com>" }, ["INBOX"], "gmail")).toBe("people");
    expect(classifyMessage({ From: "Sam <sam.notify@example.com>" }, ["INBOX"], "gmail")).toBe("people");
  });

  it("nothing to go on is People", () => {
    expect(classifyMessage({}, [], "gmail")).toBe("people");
  });
});

describe("classifyMessage: Composio work/school Gmail (sender + labels, no headers)", () => {
  it("reads labels and sender only", () => {
    expect(classifyMessage({ from: "Sam <sam@work.example>" }, ["INBOX", "UNREAD"], "gmail")).toBe("people");
    expect(classifyMessage({ from: "Course staff <staff@school.example>" }, ["INBOX", "CATEGORY_UPDATES"], "gmail")).toBe("updates");
    expect(classifyMessage({ from: "Deals <deals@shop.example>" }, ["INBOX", "CATEGORY_PROMOTIONS"], "gmail")).toBe("updates");
    expect(classifyMessage({ from: "Jira <jira@work.atlassian.example>" }, ["INBOX"], "gmail")).toBe("people");
  });
});

describe("classifyMessage: Slack", () => {
  it("a person is People", () => {
    expect(classifyMessage({ user: "U123", username: "jordan.p" }, [], "slack")).toBe("people");
  });

  it("bots are Updates", () => {
    expect(classifyMessage({ user: "", username: "Deploy Bot", bot_id: "B01" }, [], "slack")).toBe("updates");
    expect(classifyMessage({ username: "github", subtype: "bot_message" }, [], "slack")).toBe("updates");
    expect(classifyMessage({ user: "USLACKBOT", username: "slackbot" }, [], "slack")).toBe("updates");
    expect(classifyMessage({ username: "renovate[bot]" }, [], "slack")).toBe("updates");
  });

  it("a message with no user is still People (ambiguous)", () => {
    expect(classifyMessage({ username: "riley.k" }, [], "slack")).toBe("people");
  });

  it("ignores mail labels", () => {
    expect(classifyMessage({ user: "U1" }, ["CATEGORY_UPDATES"], "slack")).toBe("people");
  });
});

describe("groupByClass", () => {
  it("puts People first, keeps order inside each group, and keeps every row", () => {
    const rows = [
      { id: "a", group: "updates" as const },
      { id: "b" },
      { id: "c", group: "people" as const },
      { id: "d", group: "updates" as const },
    ];
    const groups = groupByClass(rows);
    expect(groups.map((g) => [g.group, g.rows.map((r) => r.id)])).toEqual([
      ["people", ["b", "c"]],
      ["updates", ["a", "d"]],
    ]);
    expect(groups.flatMap((g) => g.rows)).toHaveLength(rows.length);
  });

  it("leaves out an empty group", () => {
    expect(groupByClass([{ group: "updates" as const }]).map((g) => g.group)).toEqual(["updates"]);
    expect(groupByClass([])).toEqual([]);
  });
});
