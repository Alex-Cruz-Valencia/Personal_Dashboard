import { describe, expect, it } from "vitest";
import {
  addAiCorrection,
  bumpScore,
  cleanAiCorrection,
  cleanScore,
  correctionsBlock,
  KEEP_CORRECTION_MS,
  MAX_AI_CORRECTIONS,
  MAX_FEEDBACK_CHARS,
  removeAiCorrection,
  weekScore,
  type AiCorrection,
} from "./ai-feedback";

const NOW = 1_800_000_000_000;
const c = (over: Partial<AiCorrection> = {}): AiCorrection => ({
  source: "clarify",
  item: "Email from HireRight: Background check",
  suggested: "File under Jobs",
  chosen: "Task in Life Admin / Professional",
  at: NOW,
  ...over,
});

describe("cleanAiCorrection", () => {
  it("keeps a real change, trimmed to one plain line", () => {
    expect(cleanAiCorrection({ ...c(), item: "  Email <b>from</b>\n HireRight " }, NOW)).toEqual(c({ item: "Email bfrom/b HireRight" }));
  });
  it("drops a change that isn't one, a bad source, and anything missing", () => {
    expect(cleanAiCorrection(c({ chosen: "file under jobs" }), NOW)).toBeNull();
    expect(cleanAiCorrection({ ...c(), source: "other" }, NOW)).toBeNull();
    expect(cleanAiCorrection({ ...c(), item: "" }, NOW)).toBeNull();
    expect(cleanAiCorrection(null, NOW)).toBeNull();
  });
  it("forgets a correction past its keep time and dates a future one now", () => {
    expect(cleanAiCorrection(c({ at: NOW - KEEP_CORRECTION_MS - 1 }), NOW)).toBeNull();
    expect(cleanAiCorrection(c({ at: NOW + 10 * 60_000 }), NOW)?.at).toBe(NOW);
  });
});

describe("the list", () => {
  it("puts the newest first, replaces the same item, and stays capped", () => {
    const list = addAiCorrection([c({ at: 1 }), c({ item: "Other", at: 2 })], c({ chosen: "Archive", at: 3 }));
    expect(list.map((x) => x.item)).toEqual(["Email from HireRight: Background check", "Other"]);
    expect(list[0].chosen).toBe("Archive");
    let big: AiCorrection[] = [];
    for (let i = 0; i < MAX_AI_CORRECTIONS + 5; i++) big = addAiCorrection(big, c({ item: `Item ${i}`, at: i }));
    expect(big).toHaveLength(MAX_AI_CORRECTIONS);
  });
  it("forgets one by time and item", () => {
    expect(removeAiCorrection([c({ at: 1 }), c({ item: "Other", at: 1 })], 1, "Other").map((x) => x.item)).toEqual([c().item]);
  });
});

describe("correctionsBlock", () => {
  it("is empty with nothing of that kind", () => {
    expect(correctionsBlock([c()], "triage")).toBe("");
  });
  it("lists the newest of the kind, within its cap", () => {
    const block = correctionsBlock([c(), c({ source: "triage", item: "Slack" })], "clarify");
    expect(block).toContain('Email from HireRight: Background check: you suggested "File under Jobs"; I chose "Task in Life Admin / Professional".');
    expect(block).not.toContain("Slack");
    const many = Array.from({ length: 40 }, (_, i) => c({ item: `A long item name number ${i} `.repeat(4), at: i }));
    expect(correctionsBlock(many, "clarify").length).toBeLessThanOrEqual(MAX_FEEDBACK_CHARS);
  });
});

describe("score", () => {
  it("counts per day and adds up the last seven days", () => {
    let s = cleanScore(null);
    s = bumpScore(s, "2026-12-11", 3, 1);
    s = bumpScore(s, "2026-12-11", 1, 0);
    s = bumpScore(s, "2026-12-05", 2, 0);
    s = bumpScore(s, "2026-12-01", 9, 9);
    expect(s.days["2026-12-11"]).toEqual({ kept: 4, changed: 1 });
    expect(weekScore(s, "2026-12-11")).toEqual({ kept: 6, total: 7 });
  });
  it("cleans junk and keeps only the newest days", () => {
    expect(cleanScore({ days: { nope: { kept: 1 }, "2026-12-11": { kept: -2, changed: "x" } } })).toEqual({ days: { "2026-12-11": { kept: 0, changed: 0 } } });
    let s = cleanScore(null);
    for (let d = 1; d <= 31; d++) s = bumpScore(s, `2026-12-${String(d).padStart(2, "0")}`, 1, 0);
    expect(Object.keys(s.days)).toHaveLength(30);
    expect(s.days["2026-12-01"]).toBeUndefined();
  });
});
