import { describe, expect, it } from "vitest";
import { deterministicDayNote } from "./day-note";
import type { AgendaEvent, Task } from "./types";

const task = (over: Partial<Task>): Task => ({ name: "Task", priority: 2, meta: "Work", due: "Today", dueHour: null, ...over });
const meeting: AgendaEvent = { name: "Standup", start: 11, end: 11.5, kind: "meeting" } as AgendaEvent;
const tasks = [task({ id: "u", name: "Urgent thing", priority: 1 }), task({ id: "h", name: "My pick", priority: 3 })];

describe("deterministicDayNote with a Highlight", () => {
  it("names the picked task instead of the most urgent one", () => {
    const note = deterministicDayNote(9, tasks, [meeting], { highlight: { taskId: "h" } });
    expect(note).toContain("your one thing, **My pick**");
    expect(note).not.toContain("Urgent thing");
  });
  it("says 'one thing' in the plain voice", () => {
    expect(deterministicDayNote(9, tasks, [meeting], { style: "plain", highlight: { taskId: "h" } })).toBe("2h until Standup; one thing is **My pick**.");
  });
  it("keeps the comma when the name sits mid-sentence", () => {
    // 21:30 end, wind-down later, no free time left: "still open" line.
    expect(deterministicDayNote(21.9, tasks, [], { dayEnd: 22, windDown: 23, highlight: { taskId: "h" } })).toBe(
      "The day's almost done — your one thing, **My pick**, is still open.",
    );
  });
  it("falls back to its own pick when the Highlight isn't on today's list", () => {
    expect(deterministicDayNote(9, tasks, [meeting], { highlight: { taskId: "gone" } })).toContain("**Urgent thing**");
  });
  it("still says nothing about work after wind-down", () => {
    expect(deterministicDayNote(21.5, tasks, [], { windDown: 21, highlight: { taskId: "h" } })).not.toContain("My pick");
  });
});
