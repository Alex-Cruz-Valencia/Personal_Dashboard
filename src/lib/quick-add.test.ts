import { describe, expect, it } from "vitest";
import { opensQuickAdd, previewQuickAdd, quickAddProblem, QUICK_ADD_MAX, savedSummary } from "./quick-add";

const kinds = (text: string, known?: Parameters<typeof previewQuickAdd>[1]) =>
  previewQuickAdd(text, known).chips.map((c) => `${c.kind}:${c.text}`);

describe("previewQuickAdd", () => {
  it("reads the research example into title and chips", () => {
    const p = previewQuickAdd("Call dentist tomorrow 3pm p2 #Personal");
    expect(p.title).toBe("Call dentist");
    expect(p.chips).toEqual([
      { kind: "date", text: "Tomorrow 3pm", tone: "tomorrow" },
      { kind: "project", text: "Personal", tone: undefined },
      { kind: "priority", text: "P2", tone: "p2" },
    ]);
  });

  it("keeps plain text plain", () => {
    expect(previewQuickAdd("Buy milk")).toEqual({ title: "Buy milk", chips: [] });
  });

  it("collects labels and lets the last priority win", () => {
    expect(kinds("Email Sam @work @quick p3 p1")).toEqual(["label:work", "label:quick", "priority:P1"]);
    expect(previewQuickAdd("Email Sam @work p1").title).toBe("Email Sam");
  });

  it("shows no chip for P4, Todoist's no-priority", () => {
    expect(kinds("Tidy desk p4")).toEqual([]);
    expect(previewQuickAdd("Tidy desk p4").title).toBe("Tidy desk");
  });

  it("matches project names with spaces when the names are known", () => {
    expect(kinds("Plan trip #side projects", { projects: ["Side Projects", "Side"] })).toEqual(["project:side projects"]);
    expect(previewQuickAdd("Plan trip #side projects", { projects: ["Side Projects"] }).title).toBe("Plan trip");
    // Unknown: the name ends at the first space.
    expect(kinds("Plan trip #side projects")).toEqual(["project:side"]);
  });

  it("reads sections and deadlines", () => {
    expect(kinds("Draft essay /Writing {friday}")).toEqual(["deadline:Friday", "section:Writing"]);
    expect(previewQuickAdd("Draft essay /Writing {friday}").title).toBe("Draft essay");
  });

  it("doesn't take a deadline's date as the due date", () => {
    expect(kinds("Report {dec 20} tomorrow")).toEqual(["date:Tomorrow", "deadline:Dec 20"]);
  });

  it("ignores sigils inside words", () => {
    expect(kinds("Read and/or skim issue#4 a@b.c")).toEqual([]);
    expect(previewQuickAdd("Read and/or skim").title).toBe("Read and/or skim");
  });

  it.each([
    ["Pay rent next monday", "Next monday", "later"],
    ["Pay rent on fri", "On fri", "later"],
    ["Pay rent friday at 5pm", "Friday at 5pm", "later"],
    ["Stretch every weekday at 7am", "Every weekday at 7am", "later"],
    ["Call back at 3:30pm", "3:30pm", "today"],
    ["Call back 9am tomorrow", "9am tomorrow", "tomorrow"],
    ["Book flights in 3 days", "In 3 days", "later"],
    ["Renew passport march 3rd", "March 3rd", "later"],
    ["Renew passport 2027-01-15", "2027-01-15", "later"],
    ["Water plants tonight", "Tonight", "today"],
  ])("reads the date in %s", (text, chip, tone) => {
    const date = previewQuickAdd(text).chips.find((c) => c.kind === "date");
    expect(date?.text).toBe(chip);
    expect(date?.tone).toBe(tone);
  });

  it("leaves words that only look like dates", () => {
    expect(kinds("Buy sun cream")).toEqual([]);
    expect(kinds("Call Tom")).toEqual([]);
    expect(kinds("Read chapter 12")).toEqual([]);
    expect(kinds("Mayday drill")).toEqual([]);
  });

  it("takes only the first date phrase", () => {
    expect(kinds("Move meeting from friday to monday").filter((k) => k.startsWith("date"))).toEqual(["date:Friday"]);
  });
});

describe("quickAddProblem", () => {
  it("needs some text, not too much", () => {
    expect(quickAddProblem("Buy milk")).toBeNull();
    expect(quickAddProblem("   ")).toBe("text is required");
    expect(quickAddProblem(42)).toBe("text is required");
    expect(quickAddProblem("x".repeat(QUICK_ADD_MAX))).toBeNull();
    expect(quickAddProblem("x".repeat(QUICK_ADD_MAX + 1))).toMatch(/too long/);
    expect(quickAddProblem("a\u0000b")).toMatch(/control/);
  });
});

describe("savedSummary", () => {
  it("says what Todoist saved, with its priority turned back into P1–P4", () => {
    expect(savedSummary({ id: "6X7rM8997g3RQmvh", content: "Call dentist", priority: 3, due: { string: "tomorrow 3pm", date: "2026-12-17T15:00:00" } })).toEqual({
      id: "6X7rM8997g3RQmvh",
      text: "Added “Call dentist” · Tomorrow 3pm · P2",
    });
  });

  it("leaves out what wasn't set and refuses an odd id", () => {
    expect(savedSummary({ id: "../x", content: "Buy milk", priority: 1, due: null })).toEqual({ id: null, text: "Added “Buy milk”" });
  });

  it("shortens a long name", () => {
    expect(savedSummary({ id: "a", content: "y".repeat(80) }).text).toBe(`Added “${"y".repeat(39)}…”`);
  });
});

describe("opensQuickAdd", () => {
  const base = { key: "q", metaKey: false, ctrlKey: false, altKey: false, typing: false, dialogOpen: false };
  it("opens on a plain Q", () => {
    expect(opensQuickAdd(base)).toBe(true);
    expect(opensQuickAdd({ ...base, key: "Q" })).toBe(true);
  });
  it("stays shut while typing, in a dialog, with a modifier, or held down", () => {
    expect(opensQuickAdd({ ...base, typing: true })).toBe(false);
    expect(opensQuickAdd({ ...base, dialogOpen: true })).toBe(false);
    expect(opensQuickAdd({ ...base, metaKey: true })).toBe(false);
    expect(opensQuickAdd({ ...base, ctrlKey: true })).toBe(false);
    expect(opensQuickAdd({ ...base, altKey: true })).toBe(false);
    expect(opensQuickAdd({ ...base, repeat: true })).toBe(false);
    expect(opensQuickAdd({ ...base, key: "w" })).toBe(false);
  });
});
