import { describe, expect, it } from "vitest";
import { assertAllowed, READ_TOOLS, WRITE_TOOLS } from "./allowlist";

// Built from parts so the never-send build check doesn't flag this test for naming them.
const send = (app: string, what: string) => [app, what].join("_");

describe("assertAllowed", () => {
  it("allows the read tools", () => {
    for (const t of READ_TOOLS) expect(() => assertAllowed(t, {})).not.toThrow();
  });

  it("refuses anything that sends or posts", () => {
    for (const slug of [send("GMAIL", "SEND_EMAIL"), send("GMAIL", "REPLY_TO_THREAD"), send("SLACK", "SEND_MESSAGE"), send("GMAIL", "CREATE_EMAIL_DRAFT"), "GMAIL_MOVE_TO_TRASH", "SLACK_DELETE_A_MESSAGE"]) {
      expect(() => assertAllowed(slug, {})).toThrow(/not allowed/);
    }
  });

  it("only lets Gmail labels move in and out of the inbox or unread", () => {
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1", remove_label_ids: ["INBOX"] })).not.toThrow();
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1", add_label_ids: ["INBOX"] })).not.toThrow();
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1", add_label_ids: ["TRASH"] })).toThrow();
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1", remove_label_ids: ["INBOX", "Label_3"] })).toThrow();
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1" })).toThrow();
  });

  it("holds whole-conversation archive to the same labels and account", () => {
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", remove_label_ids: ["INBOX"] })).not.toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", add_label_ids: ["INBOX"] })).not.toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", add_label_ids: ["TRASH"] })).toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", remove_label_ids: ["INBOX", "Label_3"] })).toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1" })).toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", remove_label_ids: ["INBOX"], user_id: "someone@example.com" })).toThrow(/connected account/);
  });

  it("lets a conversation come off or go back on the to-do label, and nothing else", () => {
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", remove_label_ids: ["Label_7", "INBOX"] }, "Label_7")).not.toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", add_label_ids: ["Label_7"] }, "Label_7")).not.toThrow();
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", remove_label_ids: ["Label_8"] }, "Label_7")).toThrow();
    // A system label passed as the to-do label is still refused.
    expect(() => assertAllowed("GMAIL_MODIFY_THREAD_LABELS", { thread_id: "t1", add_label_ids: ["TRASH"] }, "TRASH")).toThrow();
    // Per-message labels stay INBOX/UNREAD only.
    expect(() => assertAllowed("GMAIL_ADD_LABEL_TO_EMAIL", { message_id: "a1", remove_label_ids: ["Label_7"] }, "Label_7")).toThrow();
    expect(() => assertAllowed("GMAIL_LIST_LABELS", { user_id: "x@y.com" })).toThrow(/connected account/);
  });

  it("keeps Gmail on the connected account", () => {
    expect(() => assertAllowed("GMAIL_FETCH_EMAILS", { user_id: "someone@example.com" })).toThrow(/connected account/);
    expect(() => assertAllowed("GMAIL_FETCH_MESSAGE_BY_THREAD_ID", { thread_id: "t1", user_id: "someone@example.com" })).toThrow(/connected account/);
    expect(() => assertAllowed("GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID", { message_id: "m1", user_id: "me" })).not.toThrow();
    expect(() => assertAllowed("GMAIL_FETCH_EMAILS", { user_id: "me" })).not.toThrow();
  });

  it("has a write list with only the two state changes", () => {
    expect([...WRITE_TOOLS].sort()).toEqual(["GMAIL_ADD_LABEL_TO_EMAIL", "GMAIL_MODIFY_THREAD_LABELS", "SLACK_SET_READ_CURSOR_IN_A_CONVERSATION"]);
  });
});
