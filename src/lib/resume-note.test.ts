import { describe, expect, it } from "vitest";
import { cleanResumeNote, MAX_RESUME_CHARS, RESUME_MARK, resumeNoteOf, withResumeNote, withoutResumeNote } from "./resume-note";

describe("resume note", () => {
  it("adds the note as the first line, keeping the description", () => {
    expect(withResumeNote("Draft is in Docs", "email Sam the draft")).toBe(`${RESUME_MARK}email Sam the draft\nDraft is in Docs`);
    expect(withResumeNote(undefined, "call back")).toBe(`${RESUME_MARK}call back`);
  });

  it("replaces an old note instead of stacking", () => {
    const once = withResumeNote("Body", "first");
    expect(withResumeNote(once, "second")).toBe(`${RESUME_MARK}second\nBody`);
  });

  it("removes the note when it's emptied", () => {
    expect(withResumeNote(`${RESUME_MARK}old\nBody`, "  ")).toBe("Body");
    expect(withResumeNote(`${RESUME_MARK}old`, "")).toBe("");
  });

  it("reads the note back, and nothing from a plain description", () => {
    expect(resumeNoteOf(`${RESUME_MARK}send it\nmore`)).toBe("send it");
    expect(resumeNoteOf("Next: not ours\n")).toBeNull();
    expect(resumeNoteOf(undefined)).toBeNull();
    expect(resumeNoteOf(RESUME_MARK)).toBeNull();
  });

  it("leaves a description without a note alone", () => {
    expect(withoutResumeNote("Just notes\nline 2")).toBe("Just notes\nline 2");
    expect(withoutResumeNote(`${RESUME_MARK}x\nline 2`)).toBe("line 2");
  });

  it("keeps the note to one short line", () => {
    expect(cleanResumeNote("  a\n b\t c ")).toBe("a b c");
    expect(cleanResumeNote("x".repeat(500))).toHaveLength(MAX_RESUME_CHARS);
    expect(resumeNoteOf(withResumeNote("", "line one\nline two"))).toBe("line one line two");
  });
});
