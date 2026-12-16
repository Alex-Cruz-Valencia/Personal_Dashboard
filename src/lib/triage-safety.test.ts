import { describe, expect, it } from "vitest";
import { fromRealPerson, oneClickAllowed } from "./triage-safety";

describe("fromRealPerson", () => {
  it("treats named people as people", () => {
    expect(fromRealPerson({ from: "Sam Lee" })).toBe(true);
    expect(fromRealPerson({ from: "Priya Raman" })).toBe(true);
    // A name made from an address with nothing automated in it.
    expect(fromRealPerson({ from: "J Smith" })).toBe(true);
  });

  it("treats lists, bulk mail and no-reply senders as not people", () => {
    expect(fromRealPerson({ from: "Sam Lee", bulk: true })).toBe(false);
    expect(fromRealPerson({ from: "Noreply" })).toBe(false);
    expect(fromRealPerson({ from: "no-reply@example.com" })).toBe(false);
    expect(fromRealPerson({ from: "Do Not Reply" })).toBe(false);
    expect(fromRealPerson({ from: "GitHub Notifications" })).toBe(false);
    expect(fromRealPerson({ from: "vercel[bot]" })).toBe(false);
    expect(fromRealPerson({ from: "Mailer Daemon" })).toBe(false);
    expect(fromRealPerson({ from: "Studio newsletter" })).toBe(false);
    expect(fromRealPerson({ from: "Bank Alerts" })).toBe(false);
  });

  it("doesn't mistake names that merely contain the letters", () => {
    expect(fromRealPerson({ from: "Abbott Digestive Clinic" })).toBe(true);
    expect(fromRealPerson({ from: "Robert Notifer" })).toBe(true);
  });
});

describe("oneClickAllowed", () => {
  const person = { from: "Sam Lee" };
  const list = { from: "Weekly digest", bulk: true };

  it("never offers one-click archive for a real person", () => {
    expect(oneClickAllowed({ action: "archive" }, person)).toBe(false);
  });

  it("keeps one click for bulk and automated mail", () => {
    expect(oneClickAllowed({ action: "archive" }, list)).toBe(true);
    expect(oneClickAllowed({ action: "archive" }, { from: "Noreply" })).toBe(true);
  });

  it("keeps one click for steps that don't clear the email", () => {
    for (const action of ["reply", "task", "file", "leave"] as const) {
      expect(oneClickAllowed({ action }, person)).toBe(true);
    }
  });
});
