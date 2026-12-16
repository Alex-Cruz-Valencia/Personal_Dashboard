import { describe, expect, it } from "vitest";
import { rsvpToast, selfResponse, takesTime, unanswered } from "./event-status";

describe("takesTime", () => {
  it("holds time unless free or unanswered", () => {
    expect(takesTime({})).toBe(true);
    expect(takesTime({ response: "accepted" })).toBe(true);
    expect(takesTime({ response: "tentative" })).toBe(true);
    expect(takesTime({ free: true })).toBe(false);
    expect(takesTime({ response: "needsAction" })).toBe(false);
    expect(unanswered({ response: "needsAction" })).toBe(true);
  });
});

describe("selfResponse", () => {
  it("reads your own answer from the guest list", () => {
    expect(selfResponse([{ responseStatus: "accepted" }, { self: true, responseStatus: "needsAction" }])).toBe("needsAction");
    expect(selfResponse([{ self: true, responseStatus: "tentative" }])).toBe("tentative");
  });

  it("is undefined with no guest list, when you're not on it, or for an unknown answer", () => {
    expect(selfResponse(undefined)).toBeUndefined();
    expect(selfResponse([{ responseStatus: "accepted" }])).toBeUndefined();
    expect(selfResponse([{ self: true, responseStatus: "weird" }])).toBeUndefined();
  });
});

it("words the undo toast", () => {
  expect(rsvpToast("accepted")).toBe("Answered yes");
  expect(rsvpToast("declined")).toBe("Answered no");
  expect(rsvpToast("tentative")).toBe("Answered maybe");
});
