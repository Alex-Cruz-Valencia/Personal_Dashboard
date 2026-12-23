import { describe, expect, it } from "vitest";
import { draftFrom, labBlocker, labOutcomes, outcomeName, switchOutcome, wouldDo } from "./clarify-lab";
import { SAMPLE_PROJECTS, SAMPLE_SECTIONS, sampleClarifyItems, sampleSuggestion } from "./clarify-sample";

const TODAY = "2026-12-23";
const ctx = { projects: SAMPLE_PROJECTS, sections: SAMPLE_SECTIONS, todayIso: TODAY };
const items = sampleClarifyItems(Date.parse(`${TODAY}T12:00:00Z`));
const entry = (id: string) => {
  const item = items.find((i) => i.id === id)!;
  return { item, s: sampleSuggestion(id, [], TODAY) };
};

describe("clarify lab", () => {
  it("opens an email's event with the event name, and Task switches to the work", () => {
    const e = entry("sample-e1");
    const d = draftFrom(e);
    expect(d).toMatchObject({ outcome: "event", title: "Lab meeting", start: "15:00", end: "16:00" });
    expect(switchOutcome(d, "task", e.s, false).title).toBe("Bring the draft figures to Thursday's lab meeting");
    expect(switchOutcome({ ...d, title: "Mine" }, "task", e.s, true).title).toBe("Mine");
  });

  it("says what's missing, and what the real Clarify would do", () => {
    const d = draftFrom(entry("sample-t1"));
    expect(labBlocker(d)).toBe("Pick a project");
    const ready = { ...d, projectId: "sample-school" };
    expect(labBlocker(ready)).toBeNull();
    expect(wouldDo(entry("sample-t1").item, ready, ctx)).toBe("Save “Send Evie the budget numbers” in School");
    const ps = entry("sample-s1");
    expect(wouldDo(ps.item, draftFrom(ps), ctx)).toMatch(/^Add task “Do problem set 6” in School, due \d{4}-\d{2}-\d{2}, clear the email$/);
  });

  it("offers waiting and someday only on tasks, and names trash by kind", () => {
    const email = entry("sample-e1").item;
    expect(labOutcomes(email)).not.toContain("waiting");
    expect(labOutcomes(entry("sample-t1").item)).toContain("someday");
    expect(outcomeName("trash", email)).toBe("Archive");
    expect(outcomeName("trash", entry("sample-t1").item)).toBe("Delete");
  });
});
