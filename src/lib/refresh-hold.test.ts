import { describe, expect, it } from "vitest";
import { activeHolds, holdReason, holdRefresh, IDLE_RELEASE_MS, isTypingTarget, onHoldsChange, RECENT_INPUT_MS, type HoldSignals } from "./refresh-hold";

const calm: HoldSignals = { holds: 0, pointerDown: false, dragging: false, typing: false, marked: false, sinceInput: 60_000 };

describe("holdReason", () => {
  it("lets the refresh run when nothing is going on", () => {
    expect(holdReason(calm)).toBeNull();
    expect(holdReason({ ...calm, sinceInput: Infinity })).toBeNull();
  });

  it("waits for each kind of mid-action", () => {
    expect(holdReason({ ...calm, dragging: true })).toBe("drag");
    expect(holdReason({ ...calm, pointerDown: true })).toBe("pointer");
    expect(holdReason({ ...calm, holds: 1 })).toBe("holds");
    expect(holdReason({ ...calm, typing: true })).toBe("typing");
    expect(holdReason({ ...calm, marked: true })).toBe("marked");
  });

  it("waits a moment after the last input, then runs", () => {
    expect(holdReason({ ...calm, sinceInput: 0 })).toBe("recent");
    expect(holdReason({ ...calm, sinceInput: RECENT_INPUT_MS - 1 })).toBe("recent");
    expect(holdReason({ ...calm, sinceInput: RECENT_INPUT_MS })).toBeNull();
  });

  it("gives up on a hold nobody has touched in minutes", () => {
    const forgotten = { ...calm, holds: 2, typing: true, marked: true, sinceInput: IDLE_RELEASE_MS };
    expect(holdReason(forgotten)).toBeNull();
    expect(holdReason({ ...forgotten, sinceInput: IDLE_RELEASE_MS - 1 })).toBe("holds");
  });
});

describe("isTypingTarget", () => {
  it("knows fields that take typing", () => {
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "select" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "date" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("ignores buttons, checkboxes and nothing", () => {
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT", type: "range" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("hold store", () => {
  it("counts holds, tells listeners, and lets go once", () => {
    let calls = 0;
    const off = onHoldsChange(() => calls++);
    const a = holdRefresh("popover");
    const b = holdRefresh("dialog");
    expect(activeHolds()).toBe(2);
    a();
    a(); // twice is harmless
    expect(activeHolds()).toBe(1);
    b();
    expect(activeHolds()).toBe(0);
    expect(calls).toBe(4);
    off();
    holdRefresh("after")();
    expect(calls).toBe(4);
  });
});
