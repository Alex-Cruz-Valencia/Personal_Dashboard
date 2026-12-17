import { describe, expect, it } from "vitest";
import { accountTodoItems, findLabelId, gmailUrl, labelQuery, looksBulk, mailWaiting, relativeAge, slackMatches, slackName, slackText, slackWaiting, type SlackMatch } from "./parse";

const now = new Date("2026-12-03T20:00:00Z");
const ts = (iso: string) => String(new Date(iso).getTime() / 1000);
const dm = (id: string): SlackMatch["channel"] => ({ id, is_im: true });
const msg = (over: Partial<SlackMatch> & { ts: string; channel: SlackMatch["channel"] }): SlackMatch => ({
  text: "hi",
  user: "U_THEM",
  username: "jordan.p",
  ...over,
});

describe("slackMatches", () => {
  it("reads matches from data or data_preview", () => {
    const m = msg({ ts: "1.0", channel: dm("D1") });
    expect(slackMatches({ ok: true, messages: { matches: [m] } })).toHaveLength(1);
    expect(slackMatches({ data_preview: { messages: { matches: [m] } } })).toHaveLength(1);
  });
  it("throws on Slack's ok:false (e.g. missing_scope), never an empty list", () => {
    expect(() => slackMatches({ ok: false, error: "missing_scope" })).toThrow(/missing_scope/);
  });
});

describe("slackText", () => {
  it("turns markup into plain text", () => {
    expect(slackText("hey <@U_ME> see <https://x.co/a|the doc> in <#C1|design> &amp; <!here>", "U_ME")).toBe(
      "hey @you see the doc in #design & @here",
    );
  });
  it("names people", () => expect(slackName("aoun.ali")).toBe("Aoun Ali"));
});

describe("slackWaiting", () => {
  it("carries a reply's thread from its permalink, so opening it reads the thread", () => {
    const t = ts("2026-12-03T19:00:00Z");
    const [row] = slackWaiting({
      incoming: [msg({ ts: t, channel: dm("D1"), permalink: `https://acme.slack.com/archives/D1/p1?thread_ts=1733200000.000100&cid=D1` })],
      mentions: [],
      outgoing: [],
      now,
    });
    expect(row.threadTs).toBe("1733200000.000100");
  });

  it("keeps a DM newer than my last reply, one row per conversation", () => {
    const out = slackWaiting({
      incoming: [
        msg({ ts: ts("2026-12-03T19:00:00Z"), channel: dm("D1"), text: "can you look?" }),
        msg({ ts: ts("2026-12-03T18:00:00Z"), channel: dm("D1") }),
        msg({ ts: ts("2026-12-03T10:00:00Z"), channel: dm("D2") }),
      ],
      mentions: [],
      outgoing: [msg({ ts: ts("2026-12-03T12:00:00Z"), channel: dm("D2"), user: "U_ME" })],
      selfId: "U_ME",
      now,
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ channel: "slack", where: "DM · 2 new", text: "can you look?", age: "1h", urgency: 1, sourceId: `D1:${ts("2026-12-03T19:00:00Z")}` });
  });

  it("labels channel mentions and drops my own messages", () => {
    const out = slackWaiting({
      incoming: [],
      mentions: [
        msg({ ts: ts("2026-12-03T17:00:00Z"), channel: { id: "C9", name: "design" }, text: "<@U_ME> which nav?" }),
        msg({ ts: ts("2026-12-03T17:30:00Z"), channel: { id: "C8", name: "eng" }, user: "U_ME" }),
      ],
      outgoing: [],
      selfId: "U_ME",
      now,
    });
    expect(out.map((m) => m.where)).toEqual(["@you in #design"]);
    expect(out[0].text).toBe("@you which nav?");
  });
});

describe("mail", () => {
  it("flags bulk categories and automated senders unless important", () => {
    expect(looksBulk({ messageId: "a", labelIds: ["CATEGORY_UPDATES"] })).toBe(true);
    expect(looksBulk({ messageId: "a", sender: "DALI <notifications@dali.edu>", labelIds: ["INBOX"] })).toBe(true);
    expect(looksBulk({ messageId: "a", sender: "DALI <notifications@dali.edu>", labelIds: ["INBOX", "IMPORTANT"] })).toBe(false);
    expect(looksBulk({ messageId: "a", sender: "Sam <sam@x.com>", labelIds: ["INBOX", "CATEGORY_PERSONAL"] })).toBe(false);
  });

  it("maps a message to a row that opens in the right account", () => {
    const [row] = mailWaiting(
      [{ messageId: "1a2b", sender: '"Sam Lee" <sam@x.com>', subject: "Walkthrough &amp; notes", labelIds: ["INBOX", "UNREAD"], messageTimestamp: "2026-12-03T17:00:00Z", preview: { body: "Does Thursday work?" } }],
      "work",
      "me@work.edu",
      now,
    );
    expect(row).toMatchObject({ key: "work:1a2b", from: "Sam Lee", where: "Walkthrough & notes", text: "Does Thursday work?", age: "3h" });
    expect(row.url).toBe(gmailUrl("1a2b", "me@work.edu"));
    expect(row.url).toContain("me%40work.edu");
  });

  it("keeps the conversation id, so Archive clears the whole thread", () => {
    const [withThread, without] = mailWaiting(
      [
        { messageId: "1a2b", threadId: "1a00", sender: "Sam <sam@x.com>", subject: "Hi", labelIds: ["INBOX"] },
        { messageId: "3c4d", sender: "Sam <sam@x.com>", subject: "Hi", labelIds: ["INBOX"] },
      ],
      "school",
      undefined,
      now,
    );
    expect(withThread.threadId).toBe("1a00");
    expect(without).not.toHaveProperty("threadId");
  });

  it("shows every inbox email, bulk included, one row per conversation", () => {
    const rows = mailWaiting(
      [
        { messageId: "m3", threadId: "t1", sender: "Shop <deals@shop.com>", subject: "30% off", labelIds: ["INBOX", "CATEGORY_PROMOTIONS"], messageTimestamp: "2026-12-03T19:00:00Z" },
        { messageId: "m2", threadId: "t2", sender: "Sam <sam@x.com>", subject: "Lunch?", labelIds: ["INBOX"], messageTimestamp: "2026-12-03T18:00:00Z" },
        { messageId: "m1", threadId: "t1", sender: "Shop <deals@shop.com>", subject: "Earlier", labelIds: ["INBOX", "CATEGORY_PROMOTIONS"], messageTimestamp: "2026-12-02T18:00:00Z" },
      ],
      "work",
      undefined,
      now,
    );
    expect(rows.map((r) => r.sourceId)).toEqual(["m3", "m2"]);
    expect(rows[0]).toMatchObject({ bulk: true, at: Date.parse("2026-12-03T19:00:00Z") });
    expect(rows[1]).not.toHaveProperty("bulk");
  });

  it("ages read like the inbox", () => {
    expect(relativeAge(new Date("2026-12-01T20:00:00Z"), now)).toBe("2d");
    expect(relativeAge(new Date("2026-12-03T19:58:00Z"), now)).toBe("2m");
  });
});

describe("People or Updates on Composio rows", () => {
  it("Slack: a person is People, a bot is Updates", () => {
    const out = slackWaiting({
      incoming: [
        msg({ ts: ts("2026-12-03T19:00:00Z"), channel: dm("D1") }),
        msg({ ts: ts("2026-12-03T19:10:00Z"), channel: dm("D2"), user: "", username: "Deploy Bot", bot_id: "B1" }),
      ],
      mentions: [],
      outgoing: [],
      selfId: "U_ME",
      now,
    });
    expect(Object.fromEntries(out.map((m) => [m.sourceId.split(":")[0], m.group]))).toEqual({ D1: "people", D2: "updates" });
  });

  it("work/school mail: labels and sender decide, and every row stays", () => {
    const out = mailWaiting(
      [
        { messageId: "m1", sender: "Sam <sam@x.com>", subject: "Lunch?", labelIds: ["INBOX"] },
        { messageId: "m2", sender: "Staff <staff@school.example>", subject: "Grades posted", labelIds: ["INBOX", "CATEGORY_UPDATES"] },
        { messageId: "m3", sender: "GitHub <notifications@github.com>", subject: "PR merged", labelIds: ["INBOX", "IMPORTANT"] },
      ],
      "school",
      undefined,
      now,
    );
    expect(out.map((m) => m.group)).toEqual(["people", "updates", "updates"]);
  });
});

describe("Clarify: to-do mail in another account", () => {
  it("finds the label's id by name, in any case", () => {
    const data = { labels: [{ id: "INBOX", name: "INBOX" }, { id: "Label_7", name: "@@TO-DO" }] };
    expect(findLabelId(data, "@@to-do")).toBe("Label_7");
    expect(findLabelId(data, "Later")).toBeNull();
    expect(findLabelId({}, "x")).toBeNull();
  });
  it("quotes the label in the search", () => {
    expect(labelQuery('@@TO-DO')).toBe('label:"@@TO-DO"');
    expect(labelQuery('a"b')).toBe('label:"ab"');
  });
  it("makes one item per conversation, from its newest message", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const items = accountTodoItems(
      [
        { messageId: "m1", threadId: "t1", subject: "Old", sender: "Dana <d@x.edu>", messageTimestamp: "2026-12-01T10:00:00Z", preview: { body: "first" } },
        { messageId: "m2", threadId: "t1", subject: "Re: Old", sender: "Dana <d@x.edu>", messageTimestamp: "2026-12-03T10:00:00Z", preview: { body: "newer &amp; better" } },
        { messageId: "m3", subject: "Solo", sender: "lab@x.edu" },
      ],
      "school",
      "me@x.edu",
      now,
    );
    expect(items).toEqual([
      { kind: "email", account: "school", id: "t1", messageId: "m2", title: "Re: Old", detail: "newer & better", from: "Dana", addedAt: Date.parse("2026-12-03T10:00:00Z"), url: "https://mail.google.com/mail/u/me%40x.edu/#inbox/t1" },
      { kind: "email", account: "school", id: "m3", messageId: "m3", title: "Solo", detail: "", from: "Lab", addedAt: now.getTime(), url: "https://mail.google.com/mail/u/me%40x.edu/#inbox/m3" },
    ]);
  });
});
