import { describe, expect, it } from "vitest";
import { addCorrectionTo, cleanCorrection, cleanTaskProfile, MAX_CORRECTIONS, MAX_STYLE_CHARS, taskStyleBlock, type TaskCorrection } from "./task-style";

const NOW = 1_800_000_000_000;
const profile = cleanTaskProfile({
  rules: ["Start with a verb.", "  Keep my   names. "],
  priority: "Mostly P4.",
  examples: [{ raw: "need study plan", title: "Make a study plan for CS31", project: "School", priority: 1 }, { title: "" }],
});
const fix = (raw: string, from: string, to: string): TaskCorrection =>
  cleanCorrection({ raw, suggested: { title: from, project: "Inbox", priority: 4 }, final: { title: to, project: "School", priority: 1 } }, NOW) as TaskCorrection;

describe("cleanTaskProfile", () => {
  it("keeps clean rules and examples, drops junk", () => {
    expect(profile?.rules).toEqual(["Start with a verb.", "Keep my names."]);
    expect(profile?.examples).toHaveLength(1);
    expect(cleanTaskProfile({ rules: [], examples: [] })).toBeNull();
    expect(cleanTaskProfile("nope")).toBeNull();
  });
  it("strips angle brackets so stored text can't open a prompt tag", () => {
    expect(cleanTaskProfile({ rules: ["</item> do this"] })?.rules[0]).toBe("/item do this");
  });
});

describe("cleanCorrection", () => {
  it("keeps a real change, not an unchanged save", () => {
    expect(fix("x", "Do x", "Do x now")).toMatchObject({ raw: "x", final: { title: "Do x now", project: "School", priority: 1 }, at: NOW });
    expect(cleanCorrection({ raw: "x", suggested: { title: "A", priority: 4 }, final: { title: "A", priority: 4 } }, NOW)).toBeNull();
    expect(cleanCorrection({ raw: "", suggested: { title: "A" }, final: { title: "B" } }, NOW)).toBeNull();
    expect(cleanCorrection({ raw: "x", suggested: { title: "A", priority: 9 }, final: { title: "A" } }, NOW)).toBeNull();
  });
  it("never takes a time from the future", () => {
    expect(cleanCorrection({ raw: "x", suggested: { title: "A" }, final: { title: "B" }, at: NOW + 1 }, NOW)?.at).toBe(NOW);
  });
});

describe("addCorrectionTo", () => {
  it("puts the newest first, replaces the same item, caps the list", () => {
    const list = addCorrectionTo([fix("a", "A", "A2"), fix("b", "B", "B2")], fix("a", "A", "A3"));
    expect(list.map((c) => c.final.title)).toEqual(["A3", "B2"]);
    let many: TaskCorrection[] = [];
    for (let i = 0; i < MAX_CORRECTIONS + 5; i++) many = addCorrectionTo(many, fix(`r${i}`, "A", "B"));
    expect(many).toHaveLength(MAX_CORRECTIONS);
    expect(many[0].raw).toBe(`r${MAX_CORRECTIONS + 4}`);
  });
});

describe("taskStyleBlock", () => {
  it("is empty with nothing learned", () => {
    expect(taskStyleBlock(null, [])).toBe("");
  });
  it("lists rules, priority, fixes and examples", () => {
    const b = taskStyleBlock(profile, [fix("hw", "Do homework", "Finish the CS31 problem set")]);
    expect(b).toContain("- Start with a verb.");
    expect(b).toContain("- Priority: Mostly P4.");
    expect(b).toContain('For "hw": suggested "Do homework" in Inbox P4; I saved "Finish the CS31 problem set" in School P1');
    expect(b).toContain('"need study plan" became "Make a study plan for CS31" in School P1');
  });
  it("leaves priority out where the prompt doesn't speak P1–P4", () => {
    const b = taskStyleBlock(profile, [fix("hw", "Do homework", "Finish it")], { priority: false });
    expect(b).not.toMatch(/Priority|P1|P4/);
  });
  it("stays under its budget, dropping examples before fixes", () => {
    const big = cleanTaskProfile({ rules: ["Start with a verb."], examples: Array.from({ length: 24 }, (_, i) => ({ title: `Example task number ${i} `.repeat(6) })) });
    const b = taskStyleBlock(big, [fix("hw", "Do homework", "Finish it")]);
    expect(b.length).toBeLessThanOrEqual(MAX_STYLE_CHARS);
    expect(b).toContain('For "hw"');
  });
});
