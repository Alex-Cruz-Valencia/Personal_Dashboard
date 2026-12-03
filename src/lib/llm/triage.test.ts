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

  it("drops file without a real label (other accounts have none)", () => {
    expect(parseTriage('{"suggestions":[{"n":1,"action":"file","label":"Work","summary":"x","reason":"y"}]}', emails, [])).toEqual([]);
  });
});

describe("redirectHost", () => {
  it("names only the host an outage page sends us to", () => {
    expect(redirectHost("http://outage.dartmouth.edu/?from=api&token=x")).toBe("outage.dartmouth.edu");
    expect(redirectHost(null)).toBe("another page");
    expect(redirectHost("/login")).toBe("another page");
  });
});
