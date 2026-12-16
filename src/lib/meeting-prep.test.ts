import { describe, expect, it } from "vitest";
import {
  cleanTerm,
  gmailGuestQuery,
  gmailSearchUrl,
  matchPrepTasks,
  parsePrepRequest,
  PREP_MAX_GUESTS,
  prepDate,
  prepGuests,
  prepTerms,
  todoistSearchQuery,
} from "./meeting-prep";

describe("prepGuests", () => {
  it("keeps real guests, not you, rooms or bad addresses, each once", () => {
    const r = prepGuests([
      { email: "me@x.com", name: "Me", self: true },
      { email: "Priya@Example.com", name: "Priya Shah" },
      { email: "priya@example.com", name: "Priya Shah" },
      { email: "c_123@resource.calendar.google.com", name: "Room 4" },
      { email: "not an email", name: "Odd" },
      { email: "sam@example.com", name: "sam@example.com" },
    ]);
    expect(r.emails).toEqual(["priya@example.com", "sam@example.com"]);
    expect(r.names).toEqual(["Priya Shah"]);
  });

  it("caps a big meeting", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ email: `g${i}@example.com` }));
    expect(prepGuests(many).emails).toHaveLength(PREP_MAX_GUESTS);
  });
});

describe("Gmail search", () => {
  it("finds mail from or to any guest, recent only", () => {
    expect(gmailGuestQuery(["a@x.com", "b@y.com"])).toBe("{from:a@x.com to:a@x.com from:b@y.com to:b@y.com} newer_than:90d -in:chats");
  });

  it("links to the search in the right account", () => {
    expect(gmailSearchUrl("from:a@x.com", "me@x.com")).toBe("https://mail.google.com/mail/u/me%40x.com/#search/from%3Aa%40x.com");
    expect(gmailSearchUrl("q")).toBe("https://mail.google.com/mail/u/0/#search/q");
  });
});

describe("task terms", () => {
  it("uses the title, full names and first names, skipping generic and short words", () => {
    expect(prepTerms("Budget review", ["Priya Shah", "Al Li"])).toEqual(["Budget review", "Priya Shah", "Priya", "Al Li"]);
    expect(prepTerms("Meeting", [])).toEqual([]);
    expect(prepTerms("1:1", ["Sam Ortiz"])).toEqual(["Sam Ortiz", "Sam"]);
  });

  it("strips Todoist's filter operators", () => {
    expect(cleanTerm("R&D (Q1) | #plan")).toBe("R D Q1 plan");
    expect(todoistSearchQuery(["Budget review", "Priya"])).toBe("search: Budget review | search: Priya");
    expect(todoistSearchQuery([])).toBe("");
  });

  it("keeps whole-word matches only, at most five", () => {
    const tasks = [
      { id: "1", name: "Dance class", url: "" },
      { id: "2", name: "Send Dan the slides", url: "" },
      { id: "3", name: "Prep budget review notes", url: "" },
    ];
    expect(matchPrepTasks(tasks, ["Budget review", "Dan"]).map((t) => [t.id, t.matched])).toEqual([
      ["2", "Dan"],
      ["3", "Budget review"],
    ]);
    const lots = Array.from({ length: 9 }, (_, i) => ({ id: String(i), name: `Ask Dan ${i}`, url: "" }));
    expect(matchPrepTasks(lots, ["Dan"])).toHaveLength(5);
  });
});

describe("parsePrepRequest", () => {
  it("takes a name and guests, ignoring anything else", () => {
    expect(parsePrepRequest({ name: "X", guests: [{ email: "a@x.com", name: "A", self: "yes", extra: 1 }, 5] })).toEqual({
      name: "X",
      guests: [{ email: "a@x.com", name: "A", self: false }],
    });
  });

  it("refuses other shapes", () => {
    expect(parsePrepRequest(null)).toBeNull();
    expect(parsePrepRequest({ name: 1, guests: [] })).toBeNull();
    expect(parsePrepRequest({ name: "X", guests: "a" })).toBeNull();
  });
});

describe("prepDate", () => {
  it("adds the year only when it isn't this one", () => {
    const now = Date.UTC(2026, 11, 16, 12);
    expect(prepDate(Date.UTC(2026, 11, 3, 12), now, "UTC")).toBe("Dec 3");
    expect(prepDate(Date.UTC(2025, 10, 3, 12), now, "UTC")).toBe("Nov 3, 2025");
  });
});
