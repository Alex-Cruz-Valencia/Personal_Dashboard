import { describe, expect, it } from "vitest";
import { cleanSubject, emailTaskTitle, isReplyShaped, messageTaskTitle, titleFromSelection } from "./task-title";

describe("cleanSubject", () => {
  it("drops any run of Re:/Fwd: prefixes", () => {
    expect(cleanSubject("Re: Fwd: RE:  Lab meeting moved")).toBe("Lab meeting moved");
    expect(cleanSubject("FW: Budget")).toBe("Budget");
    expect(cleanSubject("Re[2]: Budget")).toBe("Budget");
  });
  it("keeps a subject that only contains the word", () => {
    expect(cleanSubject("Reading list for Friday")).toBe("Reading list for Friday");
  });
});

describe("isReplyShaped", () => {
  it("catches titles that only say to answer", () => {
    for (const t of ["Reply to Dana: Lab meeting", "Respond to Prof. Okafor", "answer Sam's question", "Re: budget", "Write back to Mia", "Get back to the landlord"]) {
      expect(isReplyShaped(t)).toBe(true);
    }
  });
  it("lets real work through", () => {
    for (const t of ["Send Dana the draft figures", "Email Sam the room number", "Follow up with the landlord about the radiator", "Bring draft figures to lab meeting", "Replace bike light"]) {
      expect(isReplyShaped(t)).toBe(false);
    }
  });
});

describe("emailTaskTitle", () => {
  it("prefers an AI title that names work", () => {
    expect(emailTaskTitle({ subject: "Re: Lab meeting moved", aiTitle: "Bring draft figures to Thursday's lab meeting" })).toBe("Bring draft figures to Thursday's lab meeting");
  });
  it("falls back to the cleaned subject, never 'Reply to'", () => {
    expect(emailTaskTitle({ subject: "Re: Problem set 6 posted" })).toBe("Problem set 6 posted");
    expect(emailTaskTitle({ subject: "Re: Lab meeting", aiTitle: "Reply to Dana about the lab meeting" })).toBe("Lab meeting");
    expect(emailTaskTitle({ subject: "Lab", aiTitle: "   " })).toBe("Lab");
  });
});

describe("messageTaskTitle", () => {
  it("takes the first sentence of the message", () => {
    expect(messageTaskTitle("Can you review the onboarding doc by Friday? No rush otherwise.", "DM")).toBe("Can you review the onboarding doc by Friday?");
  });
  it("shortens a long sentence and falls back when empty", () => {
    expect(messageTaskTitle("x".repeat(150), "DM")).toHaveLength(100);
    expect(messageTaskTitle("   ", "#design")).toBe("#design");
  });
});

describe("titleFromSelection", () => {
  it("turns an ask into a task title", () => {
    expect(titleFromSelection("Can you bring the draft\n figures?")).toBe("Bring the draft figures");
    expect(titleFromSelection("could you please send the slides by Friday.")).toBe("Send the slides by Friday");
    expect(titleFromSelection("Hi Alex, please review section 3!")).toBe("Review section 3");
    expect(titleFromSelection("“submit the form”")).toBe("Submit the form");
  });
  it("refuses a selection that can't be a title", () => {
    expect(titleFromSelection("ok")).toBe("");
    expect(titleFromSelection("x".repeat(200))).toBe("");
  });
});
