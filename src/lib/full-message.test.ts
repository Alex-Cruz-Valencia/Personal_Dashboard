import { describe, expect, it } from "vitest";
import {
  cleanBody,
  dropSignature,
  newWords,
  composioConversation,
  fileSize,
  gmailConversation,
  linkify,
  messageIdQuery,
  MAIL_MAX,
  parseFullRequest,
  slackConversation,
  slackFullText,
  slackList,
  slackUserIds,
  splitAddress,
  splitQuoted,
  threadFromPermalink,
  withHeaders,
  type GmailApiMessage,
} from "./full-message";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");

describe("parseFullRequest", () => {
  it("accepts mail ids and an optional thread", () => {
    expect(parseFullRequest({ channel: "work", id: "19b11732c1b578fd" })).toEqual({ channel: "work", messageId: "19b11732c1b578fd" });
    expect(parseFullRequest({ channel: "personal", id: "19b11732c1b578fd", thread: "19b11732c1b57000" })).toEqual({
      channel: "personal",
      messageId: "19b11732c1b578fd",
      threadId: "19b11732c1b57000",
    });
  });

  it("accepts Slack channel:ts and a thread root", () => {
    expect(parseFullRequest({ channel: "slack", id: "D0123ABCD:1733500000.123456", thread: "1733400000.000100" })).toEqual({
      channel: "slack",
      slackChannel: "D0123ABCD",
      ts: "1733500000.123456",
      threadTs: "1733400000.000100",
    });
    // A thread equal to the message is the message itself.
    expect(parseFullRequest({ channel: "slack", id: "C0123ABCD:1733500000.123456", thread: "1733500000.123456" })).toEqual({
      channel: "slack",
      slackChannel: "C0123ABCD",
      ts: "1733500000.123456",
    });
  });

  it("refuses anything that could reach a URL unchecked", () => {
    for (const q of [
      { channel: "work", id: "../profile" },
      { channel: "work", id: "19b11732c1b578fd", thread: "x/y" },
      { channel: "email", id: "19b11732c1b578fd" },
      { channel: "slack", id: "C0123ABCD:1733500000.123456:extra" },
      { channel: "slack", id: "general:1733500000.123456" },
      { channel: "slack", id: "C0123ABCD:1733500000.123456", thread: "abc" },
      { channel: "personal", id: null },
    ]) {
      expect(parseFullRequest(q)).toBeNull();
    }
  });
});

describe("text helpers", () => {
  it("cleans and caps a body", () => {
    expect(cleanBody("a\r\n\r\n\r\n\r\nb​  \nc")).toBe("a\n\nb\nc");
    expect(cleanBody("x".repeat(30), 10)).toBe(`${"x".repeat(10)}\n…`);
  });

  it("folds a Gmail-style quote", () => {
    const body = "Sounds good, see you then.\n\nOn Tue, Dec 2, 2026 at 9:14 AM Sam Lee <sam@x.com> wrote:\n> Does Thursday work?\n> Sam";
    expect(splitQuoted(body)).toEqual({ text: "Sounds good, see you then.", quoted: "On Tue, Dec 2, 2026 at 9:14 AM Sam Lee <sam@x.com> wrote:\n> Does Thursday work?\n> Sam" });
  });

  it("folds an Outlook header block and a wrapped 'wrote:' line", () => {
    expect(splitQuoted("Yes.\n\nFrom: Sam Lee\nSent: Tuesday\nSubject: Hi\n\nOld").text).toBe("Yes.");
    expect(splitQuoted("Ok!\n\nOn Tue, Dec 2, 2026 at 9:14 AM Sam Lee <\nsam@x.com> wrote:\n> hi").text).toBe("Ok!");
  });

  it("leaves text with nothing quoted, or only quoted, whole", () => {
    expect(splitQuoted("Just a note.\nOn second thought, fine.")).toEqual({ text: "Just a note.\nOn second thought, fine." });
    expect(splitQuoted("> all quoted")).toEqual({ text: "> all quoted" });
  });

  it("links only http(s) addresses, without trailing punctuation", () => {
    expect(linkify("See https://x.com/a?b=1. And javascript:alert(1) or <b>.")).toEqual([
      { text: "See " },
      { href: "https://x.com/a?b=1", text: "https://x.com/a?b=1" },
      { text: ". And javascript:alert(1) or <b>." },
    ]);
    expect(linkify("(https://en.wikipedia.org/wiki/Foo_(bar))")).toEqual([
      { text: "(" },
      { href: "https://en.wikipedia.org/wiki/Foo_(bar)", text: "https://en.wikipedia.org/wiki/Foo_(bar)" },
      { text: ")" },
    ]);
  });

  it("splits a From header and sizes files", () => {
    expect(splitAddress('"Priya Raman" <priya@x.com>')).toEqual({ name: "Priya Raman", address: "priya@x.com" });
    expect(splitAddress("priya@x.com")).toEqual({ name: "priya@x.com", address: "priya@x.com" });
    expect(fileSize(500)).toBe("500 B");
    expect(fileSize(84_000)).toBe("82 KB");
    expect(fileSize(2_400_000)).toBe("2.3 MB");
    expect(fileSize(undefined)).toBe("");
  });
});

const gm = (id: string, at: number, from: string, text: string, extra: Partial<GmailApiMessage> = {}): GmailApiMessage => ({
  id,
  internalDate: String(at),
  payload: {
    mimeType: "multipart/mixed",
    headers: [
      { name: "From", value: from },
      { name: "To", value: "me@x.com" },
      { name: "Subject", value: "Walkthrough &amp; notes" },
    ],
    parts: [
      { mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64(text) } }, { mimeType: "text/html", body: { data: b64("<p>html</p>") } }] },
      { mimeType: "application/pdf", filename: "agenda.pdf", body: { size: 84_000, attachmentId: "a1" } },
    ],
  },
  ...extra,
});

describe("gmailConversation", () => {
  it("orders a thread oldest first, marks the row's message and mine, lists attachments", () => {
    const full = gmailConversation(
      [gm("bbb", 2000, "Me <me@x.com>", "Following up"), gm("aaa", 1000, '"Sam Lee" <sam@x.com>', "Does Thursday work?")],
      "bbb",
      "ME@x.com",
    );
    expect(full.kind).toBe("mail");
    expect(full.subject).toBe("Walkthrough & notes");
    expect(full.items.map((i) => i.id)).toEqual(["aaa", "bbb"]);
    expect(full.items[0]).toMatchObject({ from: "Sam Lee", fromAddress: "sam@x.com", to: "me@x.com", body: "Does Thursday work?" });
    expect(full.items[0].attachments).toEqual([{ name: "agenda.pdf", type: "application/pdf", size: 84_000 }]);
    expect(full.items[1]).toMatchObject({ focus: true, mine: true });
  });

  it("falls back to HTML as text, and drops drafts", () => {
    const html: GmailApiMessage = { id: "ccc", internalDate: "3000", payload: { mimeType: "text/html", body: { data: b64("<p>Hello<br>there &amp; <a href=\"https://x.com\">link</a></p><script>bad()</script>") } } };
    const draft = gm("ddd", 4000, "Me <me@x.com>", "unsent", { labelIds: ["DRAFT"] });
    const full = gmailConversation([html, draft], "ccc");
    expect(full.items).toHaveLength(1);
    expect(full.items[0].body).toBe("Hello\nthere & link (https://x.com)");
  });

  it("keeps the newest few and counts the rest, never losing the row's message", () => {
    const many = Array.from({ length: MAIL_MAX + 3 }, (_, i) => gm(`m${String(i).padStart(2, "0")}`, 1000 + i, "a@x.com", `n${i}`));
    const newest = gmailConversation(many, "m10");
    expect(newest.items).toHaveLength(MAIL_MAX);
    expect(newest.more).toBe(3);
    const oldest = gmailConversation(many, "m00");
    expect(oldest.items[0]).toMatchObject({ id: "m00", focus: true });
  });
});

describe("composioConversation", () => {
  it("reads a thread answer, preferring Composio's plain text", () => {
    const full = composioConversation(
      {
        messages: [
          { messageId: "m2", sender: "Sam <sam@x.com>", to: "me@x.com", subject: "Re: Plan", messageTimestamp: "2026-12-02T10:00:00Z", messageText: "Second", attachmentList: [{ filename: "a.png", mimeType: "image/png" }] },
          { messageId: "m1", sender: "Sam <sam@x.com>", subject: "Plan", messageTimestamp: "2026-12-01T10:00:00Z", messageText: "First" },
        ],
      },
      "m2",
    );
    expect(full.subject).toBe("Re: Plan");
    expect(full.items.map((i) => [i.id, i.body, Boolean(i.focus)])).toEqual([
      ["m1", "First", false],
      ["m2", "Second", true],
    ]);
    expect(full.items[1].attachments).toEqual([{ name: "a.png", type: "image/png" }]);
  });

  it("reads a single message answer", () => {
    const full = composioConversation({ messageId: "m1", sender: "a@x.com", subject: "Hi", messageText: "", payload: { mimeType: "text/plain", body: { data: b64("From parts") } } }, "m1");
    expect(full.items).toHaveLength(1);
    expect(full.items[0].body).toBe("From parts");
  });
});

describe("Slack", () => {
  it("reads lists and refuses Slack's ok:false", () => {
    expect(slackList({ ok: true, messages: [{ ts: "1.000001" }, { nope: 1 }] })).toHaveLength(1);
    expect(() => slackList({ ok: false, error: "not_in_channel" })).toThrow(/not_in_channel/);
  });

  it("names people, mentions and links in full text", () => {
    expect(slackFullText("Hey <@U1> and <@U2|riley>, see <https://x.com|the doc> in <#C1|design> &amp; <!here>", { U1: "Sam Lee" }, "U9")).toBe(
      "Hey @Sam Lee and @riley, see the doc (https://x.com) in #design & @here",
    );
    expect(slackFullText("ping <@U9>", {}, "U9")).toBe("ping @you");
  });

  it("asks for names it doesn't have", () => {
    expect(slackUserIds([{ ts: "1", user: "U1", text: "<@U2> hi" }, { ts: "2", user: "U3", user_profile: { real_name: "Riley" } }]).sort()).toEqual(["U1", "U2"]);
  });

  it("orders a thread, marks the row's message and mine, keeps safe file links only", () => {
    const full = slackConversation(
      [
        { ts: "1733500100.000200", user: "U1", text: "Reply" },
        { ts: "1733500000.000100", user: "U9", text: "Root", reply_count: 3 },
        { ts: "1733500050.000150", subtype: "channel_join", user: "U2", text: "joined" },
        {
          ts: "1733500200.000300",
          user: "U2",
          user_profile: { real_name: "Riley K" },
          text: "Files",
          files: [
            { name: "a.pdf", size: 1000, permalink: "https://acme.slack.com/files/U2/F1/a.pdf" },
            { title: "Evil", permalink: "javascript:alert(1)" },
          ],
        },
      ],
      "1733500100.000200",
      { U1: "Sam Lee" },
      "U9",
      5,
    );
    expect(full.items.map((i) => i.from)).toEqual(["You", "Sam Lee", "Riley K"]);
    expect(full.items[0].mine).toBe(true);
    expect(full.items[1].focus).toBe(true);
    expect(full.items[2].attachments).toEqual([{ name: "a.pdf", size: 1000, url: "https://acme.slack.com/files/U2/F1/a.pdf" }, { name: "Evil" }]);
    expect(full.more).toBe(2);
  });

  it("finds a reply's thread in its permalink", () => {
    expect(threadFromPermalink("https://acme.slack.com/archives/C1/p1733500100000200?thread_ts=1733500000.000100&cid=C1")).toBe("1733500000.000100");
    expect(threadFromPermalink("https://acme.slack.com/archives/C1/p1733500100000200")).toBeUndefined();
    expect(threadFromPermalink(undefined)).toBeUndefined();
  });
});

describe("reading one Composio email without its payload", () => {
  const meta = {
    messageId: "m1",
    payload: { headers: [{ name: "Message-Id", value: "<abc.123+x=y@mail.example.com>" }, { name: "Cc", value: "Riley <r@x.com>" }] },
  };

  it("searches by the Message-ID header, brackets dropped", () => {
    expect(messageIdQuery(meta)).toBe("rfc822msgid:abc.123+x=y@mail.example.com");
  });

  it("refuses a missing or odd Message-ID", () => {
    expect(messageIdQuery({ payload: { headers: [] } })).toBeNull();
    expect(messageIdQuery({ payload: { headers: [{ name: "Message-ID", value: "<a b@x> OR in:sent" }] } })).toBeNull();
    expect(messageIdQuery(null)).toBeNull();
  });

  it("keeps only the searched message and adds the headers for Cc", () => {
    const one = withHeaders({ messages: [{ messageId: "other" }, { messageId: "m1", sender: "Sam <s@x.com>", to: "me@x.com", messageText: "Hello", subject: "Hi" }] }, meta, "m1");
    expect(one).not.toBeNull();
    const full = composioConversation(one, "m1");
    expect(full.items[0]).toMatchObject({ body: "Hello", cc: "Riley <r@x.com>", to: "me@x.com", focus: true });
    expect(withHeaders({ messages: [{ messageId: "other" }] }, meta, "m1")).toBeNull();
  });
});

describe("newWords", () => {
  it("keeps only the new words of a reply: no quoted history, no signature", () => {
    const body = "Can you send the slides by Friday?\n\nThanks,\nSam\n-- \nSam Lee | Lab manager\n\nOn Tue, Dec 22, 2026 at 9:00 AM Dana <d@x.edu> wrote:\n> old stuff\n> more";
    expect(newWords(body)).toBe("Can you send the slides by Friday?\n\nThanks,\nSam");
  });
  it("cuts a phone footer but never the whole message", () => {
    expect(dropSignature("Running late\nSent from my iPhone")).toBe("Running late");
    expect(dropSignature("Sent from my iPhone")).toBe("Sent from my iPhone");
  });
  it("cuts the history before the length cap, so the new words survive a long thread", () => {
    const body = `Please review section 3.\n\nOn Mon, Dec 21, 2026, Ana wrote:\n${"> x\n".repeat(5000)}`;
    expect(newWords(body, 100)).toBe("Please review section 3.");
  });
});
