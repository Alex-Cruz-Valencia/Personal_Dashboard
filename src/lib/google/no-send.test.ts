import { describe, expect, it } from "vitest";
import { isGmailDelete, isGmailSend } from "./no-send";

const G = "https://gmail.googleapis.com/gmail/v1/users/me";

describe("never send", () => {
  it("refuses Gmail's send endpoints and batches", () => {
    expect(isGmailSend(`${G}/messages/send`)).toBe(true);
    expect(isGmailSend(`${G}/drafts/send`)).toBe(true);
    expect(isGmailSend(`${G}/messages%2Fsend`)).toBe(true);
    expect(isGmailSend("https://www.googleapis.com/batch/gmail/v1")).toBe(true);
    expect(isGmailSend(`${G}/drafts`)).toBe(false);
  });
});

describe("never delete", () => {
  it("refuses trash, untrash and the bulk forms", () => {
    expect(isGmailDelete(`${G}/messages/18c2f0a9/trash`, "POST")).toBe(true);
    expect(isGmailDelete(`${G}/threads/18c2f0a9/trash`, "POST")).toBe(true);
    expect(isGmailDelete(`${G}/threads/18c2f0a9/untrash`, "POST")).toBe(true);
    expect(isGmailDelete(`${G}/messages/batchDelete`, "POST")).toBe(true);
    expect(isGmailDelete(`${G}/threads%2F18c2f0a9%2Ftrash`, "POST")).toBe(true);
  });

  it("refuses a DELETE on a message or conversation", () => {
    expect(isGmailDelete(`${G}/messages/18c2f0a9`, "DELETE")).toBe(true);
    expect(isGmailDelete(`${G}/threads/18c2f0a9`, "delete")).toBe(true);
  });

  it("allows reading, labeling and archiving, and other Google APIs", () => {
    expect(isGmailDelete(`${G}/threads/18c2f0a9/modify`, "POST")).toBe(false);
    expect(isGmailDelete(`${G}/messages/18c2f0a9?format=full`)).toBe(false);
    expect(isGmailDelete(`${G}/threads/18c2f0a9`, "GET")).toBe(false);
    expect(isGmailDelete("https://www.googleapis.com/calendar/v3/calendars/primary/events/abc", "DELETE")).toBe(false);
  });
});
