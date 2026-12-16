import { describe, expect, it } from "vitest";
import { missingLine, setupStage } from "./setup-stage";

describe("setup stages", () => {
  it("keeps every card in the demo", () => {
    expect(setupStage({ calendar: "off", tasks: "off" }, "hosted")).toEqual({ calendar: true, tasks: true, missing: [] });
  });
  it("hides a card whose service isn't set up, and names it", () => {
    expect(setupStage({ calendar: "live", tasks: "off" }, null)).toEqual({ calendar: true, tasks: false, missing: ["Todoist"] });
    expect(setupStage({ calendar: "off", tasks: "off" }, null).missing).toEqual(["Google Calendar", "Todoist"]);
  });
  it("still shows a card whose service is set up but failed (it explains the failure)", () => {
    expect(setupStage({ calendar: "mock", tasks: "live" }, null)).toEqual({ calendar: true, tasks: true, missing: [] });
  });
  it("words the hint", () => {
    expect(missingLine([])).toBeNull();
    expect(missingLine(["Todoist"])).toBe("Todoist isn't connected yet.");
    expect(missingLine(["Google Calendar", "Todoist"])).toBe("Google Calendar and Todoist aren't connected yet.");
  });
});
