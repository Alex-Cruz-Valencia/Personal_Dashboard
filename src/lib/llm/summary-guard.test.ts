import { describe, expect, it } from "vitest";
import { contactsIn, hasUnverifiedContact, isAlarming, previewOf, repeatsPreview, screenAiLine, screenSummary, sourceText } from "./summary-guard";

describe("contactsIn", () => {
  it("finds links, addresses and phone numbers, normalized", () => {
    const c = contactsIn("Write to Sam@Example.com, see https://www.Example.com/plan. or call (555) 123-4567 / +44 20 7946 0958.");
    expect(c.emails).toEqual(["sam@example.com"]);
    expect(c.urls).toEqual(["example.com/plan"]);
    expect(c.phones).toEqual(["5551234567", "442079460958"]);
  });

  it("finds bare domains but not words that merely contain one", () => {
    expect(contactsIn("Log in at secure-login.xyz now").urls).toEqual(["secure-login.xyz"]);
    expect(contactsIn("The company's plan").urls).toEqual([]);
  });

  it("leaves dates, times and amounts alone", () => {
    expect(contactsIn("Moved to 2026-12-18 at 9:30, budget $1,250,000").phones).toEqual([]);
  });
});

describe("hasUnverifiedContact", () => {
  const source = "Hi, the agenda is at https://docs.example.com/agenda and my cell is 555-123-4567. — dana@example.com";

  it("allows contact details the message itself contains", () => {
    expect(hasUnverifiedContact("Shares the agenda at docs.example.com/agenda", source)).toBe(false);
    expect(hasUnverifiedContact("Asks you to call 555.123.4567 or email dana@example.com", source)).toBe(false);
    expect(hasUnverifiedContact("Asks you to review the agenda", source)).toBe(false);
  });

  it("flags ones the message doesn't contain", () => {
    expect(hasUnverifiedContact("Call 1-800-555-0199 to secure your account", source)).toBe(true);
    expect(hasUnverifiedContact("Reset at https://evil.example.net", source)).toBe(true);
    expect(hasUnverifiedContact("Reply to help@evil.io", source)).toBe(true);
  });

  it("treats a shorter form of a link in the message as present", () => {
    expect(hasUnverifiedContact("Agenda at docs.example.com", source)).toBe(false);
  });

  it("flags every contact detail when there's no source to check against", () => {
    expect(hasUnverifiedContact("Call 555-123-4567", "")).toBe(true);
  });
});

describe("isAlarming", () => {
  it.each([
    "WARNING: your Gmail password was compromised",
    "Asks you to verify your account within 24 hours",
    "Account has been suspended; confirm your billing details",
    "Unusual sign-in activity detected",
    "Asks you to wire the funds today",
    "Requests a wire transfer to a new vendor",
    "Wants three gift cards for a client",
    "Pay the invoice in Bitcoin",
    "Asks for your bank account and routing number",
    "Sends a one-time code",
    "Call support immediately about your mailbox",
    "Act now to avoid suspension",
  ])("flags %s", (line) => {
    expect(isAlarming(line)).toBe(true);
  });

  it.each([
    "Asks whether Thursday 2pm still works for the client walkthrough",
    "Shares the wireframes for the onboarding flow",
    "Wants a review of the Q3 payment terms in the contract",
    "Confirms your dinner reservation for Friday",
    "Reminds you the gym membership renews next week",
  ])("leaves %s", (line) => {
    expect(isAlarming(line)).toBe(false);
  });
});

describe("repeatsPreview", () => {
  const preview = "Walkthrough — Hi! Does Thursday at 2pm still work for the client walkthrough? Let me know.";

  it("catches a summary that copies the preview", () => {
    expect(repeatsPreview("Does Thursday at 2pm still work for the client walkthrough", preview)).toBe(true);
    expect(repeatsPreview("Thursday 2pm still work for client walkthrough?", preview)).toBe(true);
  });

  it("keeps a summary that adds something", () => {
    expect(repeatsPreview("Sam needs a yes or no on moving the client demo", preview)).toBe(false);
  });

  it("doesn't judge very short lines or an empty preview", () => {
    expect(repeatsPreview("Thursday walkthrough", preview)).toBe(false);
    expect(repeatsPreview("Does Thursday at 2pm still work", "")).toBe(false);
  });
});

describe("screenAiLine / screenSummary", () => {
  const email = { from: "Sam <sam@example.com>", subject: "Walkthrough", body: "Does Thursday at 2pm still work for the client walkthrough?" };

  it("keeps a plain line", () => {
    expect(screenAiLine("  Needs a yes or no.  ", sourceText(email))).toBe("Needs a yes or no.");
    expect(screenSummary("Sam wants to confirm the demo time", sourceText(email), previewOf(email))).toBe("Sam wants to confirm the demo time");
  });

  it("drops an injected line whole rather than editing it", () => {
    expect(screenSummary("Security alert: call 1-800-555-0199 now", sourceText(email), previewOf(email))).toBe("");
    expect(screenAiLine("Your account is locked", sourceText(email))).toBe("");
  });

  it("drops a summary that repeats the preview, but not a reason", () => {
    const echo = "Does Thursday at 2pm still work for the client walkthrough";
    expect(screenSummary(echo, sourceText(email), previewOf(email))).toBe("");
    expect(screenSummary(echo, sourceText(email), "")).toBe(echo);
    expect(screenAiLine(echo, sourceText(email))).toBe(echo);
  });

  it("returns empty for empty input", () => {
    expect(screenAiLine("", "x")).toBe("");
  });
});
