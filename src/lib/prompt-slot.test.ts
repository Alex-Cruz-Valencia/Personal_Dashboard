import { describe, expect, it } from "vitest";
import { moreLabel, overdueInList, pickPrompt, PROMPT_ORDER, reviewWants, sourceWants, type PromptKind, type PromptWants } from "./prompt-slot";
import type { SourceIssue } from "./source-issues";
import type { Task } from "./types";

/** Every subset of the six prompts: 64 states. */
function everyState(): PromptWants[] {
  const out: PromptWants[] = [];
  for (let mask = 0; mask < 1 << PROMPT_ORDER.length; mask++) {
    const wants: PromptWants = {};
    PROMPT_ORDER.forEach((k, i) => {
      if (mask & (1 << i)) wants[k] = true;
    });
    out.push(wants);
  }
  return out;
}

describe("pickPrompt", () => {
  it("keeps the agreed order", () => {
    expect(PROMPT_ORDER).toEqual(["source", "resume", "review", "weekly", "highlight", "since"]);
  });

  it("shows nothing when nothing wants to", () => {
    expect(pickPrompt({})).toEqual({ winner: null, rest: [] });
    expect(pickPrompt({ source: false, since: false })).toEqual({ winner: null, rest: [] });
  });

  it("each prompt alone wins", () => {
    for (const k of PROMPT_ORDER) expect(pickPrompt({ [k]: true })).toEqual({ winner: k, rest: [] });
  });

  describe.each(everyState())("state %o", (wants) => {
    const wanting = PROMPT_ORDER.filter((k) => wants[k]);
    const { winner, rest } = pickPrompt(wants);

    it("renders exactly one prompt when any wants to, else none", () => {
      expect(winner === null ? 0 : 1).toBe(wanting.length ? 1 : 0);
    });

    it("picks the earliest in the order and keeps every other one, in order, behind n more", () => {
      expect(winner).toBe(wanting[0] ?? null);
      expect(rest).toEqual(wanting.slice(1));
      expect(new Set([winner, ...rest]).size).toBe(wanting.length + (winner ? 0 : 1));
    });

    it("never puts a broken source behind n more", () => {
      expect(rest).not.toContain("source" satisfies PromptKind);
      if (wants.source) expect(winner).toBe("source");
    });
  });
});

describe("moreLabel", () => {
  it("counts what waits", () => {
    expect(moreLabel(1)).toBe("1 more");
    expect(moreLabel(4)).toBe("4 more");
  });
});

describe("sourceWants", () => {
  const issue: SourceIssue = { service: "todoist", what: "Today's tasks", kind: "error", reason: "Todoist didn't answer" } as SourceIssue;
  it("wants to show for a failed read, a failed connect, or a sign-in about to end", () => {
    expect(sourceWants([issue], null, null)).toBe(true);
    expect(sourceWants([], { reason: "x" }, null)).toBe(true);
    expect(sourceWants([], null, "Google sign-in ends tomorrow")).toBe(true);
  });
  it("stays quiet when everything answered", () => {
    expect(sourceWants([], null, null)).toBe(false);
    expect(sourceWants([], null, "")).toBe(false);
  });
});

const task = (over: Partial<Task>): Task => ({ name: "t", priority: 2, meta: "Inbox", due: "Today", dueHour: null, ...over });

describe("overdueInList", () => {
  it("is on when a late task is on the card", () => {
    expect(overdueInList([task({}), task({ overdueDays: 2 })], "comfortable")).toBe(true);
  });
  it("is off with nothing late", () => {
    expect(overdueInList([task({}), task({ overdueDays: 0 })], "comfortable")).toBe(false);
    expect(overdueInList([], "comfortable")).toBe(false);
  });
  it("follows Focused view, which hides lower-priority rows", () => {
    expect(overdueInList([task({ priority: 3, overdueDays: 4 })], "focused")).toBe(false);
    expect(overdueInList([task({ priority: 1, overdueDays: 4 })], "focused")).toBe(true);
  });
});

describe("reviewWants", () => {
  const base = { count: 3, mode: "morning" as const, open: false, later: null, slot: "2026-12-16:morning", closed: false, overdueShown: false };
  it("offers a due review", () => {
    expect(reviewWants(base)).toBe(true);
    expect(reviewWants({ ...base, mode: "night", slot: "2026-12-16:night" })).toBe(true);
  });
  it("stands down with nothing to review, while open, after Later, or once the day is closed", () => {
    expect(reviewWants({ ...base, count: 0 })).toBe(false);
    expect(reviewWants({ ...base, open: true })).toBe(false);
    expect(reviewWants({ ...base, later: base.slot })).toBe(false);
    expect(reviewWants({ ...base, closed: true })).toBe(false);
  });
  it("lets Later of another slot pass", () => {
    expect(reviewWants({ ...base, later: "2026-12-15:morning" })).toBe(true);
  });
  it("leaves overdue to the Overdue group in the morning, but still offers the night review", () => {
    expect(reviewWants({ ...base, overdueShown: true })).toBe(false);
    expect(reviewWants({ ...base, mode: "night", overdueShown: true })).toBe(true);
  });
});
