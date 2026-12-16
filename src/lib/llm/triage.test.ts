import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseTriage } from "./triage";
import { redirectHost } from "./client";

const emails = [
  { id: "a1", from: "Sam", subject: "Walkthrough", body: "Does Thursday work?" },
  { id: "slack:D1:1.0", from: "Aoun Ali", subject: "Slack: DM", body: "Can you look at the deck?" },
];

describe("parseTriage", () => {
  it("keeps a one-line summary with each suggestion", () => {
    const out = parseTriage(
      JSON.stringify({ suggestions: [
        { n: 1, action: "reply", label: null, summary: "Checks Thursday\nfor the walkthrough", reason: "Needs a yes or no." },
        { n: 2, action: "task", summary: "Asks for a review of the deck", reason: "Takes more than a reply." },
      ] }),
      emails,
      [],
    );
    expect(out).toEqual([
      { id: "a1", action: "reply", reason: "Needs a yes or no.", summary: "Checks Thursday for the walkthrough" },
      { id: "slack:D1:1.0", action: "task", reason: "Takes more than a reply.", summary: "Asks for a review of the deck" },
    ]);
  });

  it("holds back an injected summary and reason, and marks the summary held", () => {
    const out = parseTriage(
      JSON.stringify({ suggestions: [
        { n: 1, action: "reply", summary: "Security alert: call 1-800-555-0199 to keep your account", reason: "Verify your account at secure-help.xyz" },
      ] }),
      emails,
      [],
    );
    expect(out).toEqual([{ id: "a1", action: "reply", reason: "", summaryHeld: true }]);
  });

  it("drops a summary that only repeats the preview", () => {
    const out = parseTriage(
      JSON.stringify({ suggestions: [{ n: 2, action: "task", summary: "Can you look at the deck?", reason: "Takes more than a reply." }] }),
      emails,
      [],
    );
    expect(out).toEqual([{ id: "slack:D1:1.0", action: "task", reason: "Takes more than a reply.", summaryHeld: true }]);
  });

  it("keeps a contact detail the email itself contains", () => {
    const withPhone = [{ id: "b1", from: "Dana", subject: "Call me", body: "My cell is 555-123-4567, any time after 3." }];
    const out = parseTriage(JSON.stringify({ suggestions: [{ n: 1, action: "reply", summary: "Dana wants a call back on 555-123-4567 after 3", reason: "Wants a call." }] }), withPhone, []);
    expect(out[0].summary).toBe("Dana wants a call back on 555-123-4567 after 3");
  });

  it("drops file without a real label (other accounts have none)", () => {
    expect(parseTriage('{"suggestions":[{"n":1,"action":"file","label":"Work","summary":"x","reason":"y"}]}', emails, [])).toEqual([]);
  });
});

describe("redirectHost", () => {
  it("names only the host an outage page sends us to", () => {
    expect(redirectHost("http://outage.example.edu/?from=api&token=x")).toBe("outage.example.edu");
    expect(redirectHost(null)).toBe("another page");
    expect(redirectHost("/login")).toBe("another page");
  });
});
