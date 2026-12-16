import { describe, expect, it } from "vitest";
import { isTypingTarget, joinLink, joinTarget, meetingLinkIn, meetingLinkOf, safeMeetingLink } from "./meeting-link";

describe("safeMeetingLink", () => {
  it("allows https links on known meeting hosts and their subdomains", () => {
    expect(safeMeetingLink("https://meet.google.com/abc-defg-hij")).toBe("https://meet.google.com/abc-defg-hij");
    expect(safeMeetingLink("https://acme.zoom.us/j/123?pwd=x")).toBe("https://acme.zoom.us/j/123?pwd=x");
    expect(safeMeetingLink("https://teams.microsoft.com/l/meetup-join/1")).toBeDefined();
  });

  it("refuses http, other schemes, look-alike hosts, credentials and ports", () => {
    expect(safeMeetingLink("http://zoom.us/j/1")).toBeUndefined();
    expect(safeMeetingLink("javascript:alert(1)")).toBeUndefined();
    expect(safeMeetingLink("https://zoom.us.evil.example/j/1")).toBeUndefined();
    expect(safeMeetingLink("https://evilzoom.us/j/1")).toBeUndefined();
    expect(safeMeetingLink("https://user@zoom.us/j/1")).toBeUndefined();
    expect(safeMeetingLink("https://zoom.us:8443/j/1")).toBeUndefined();
    expect(safeMeetingLink("not a url")).toBeUndefined();
    expect(safeMeetingLink(undefined)).toBeUndefined();
  });
});

describe("meetingLinkOf", () => {
  it("prefers Google's own Meet link, then the conference entry", () => {
    expect(meetingLinkOf({ hangoutLink: "https://meet.google.com/a", location: "https://zoom.us/j/1" })).toBe("https://meet.google.com/a");
    expect(
      meetingLinkOf({ conferenceData: { entryPoints: [{ entryPointType: "phone", uri: "tel:+1" }, { entryPointType: "video", uri: "https://acme.zoom.us/j/9" }] } }),
    ).toBe("https://acme.zoom.us/j/9");
  });

  it("falls back to a link in the location, then the description", () => {
    expect(meetingLinkOf({ location: "Room 4 / https://zoom.us/j/5." })).toBe("https://zoom.us/j/5");
    expect(meetingLinkOf({ description: 'Join: <a href="https://teams.microsoft.com/l/x">here</a> or https://example.com' })).toBe(
      "https://teams.microsoft.com/l/x",
    );
  });

  it("skips unsafe candidates and finds none in plain text", () => {
    expect(meetingLinkOf({ hangoutLink: "http://meet.google.com/a", description: "https://example.com/zoom.us" })).toBeUndefined();
    expect(meetingLinkIn("Corner room")).toBeUndefined();
  });
});

describe("joinLink", () => {
  const event = { meetingLink: "https://zoom.us/j/1" };
  it("shows from ten minutes before until the meeting ends", () => {
    expect(joinLink({ mode: "next", minutes: 11, event })).toBeNull();
    expect(joinLink({ mode: "next", minutes: 10, event })).toBe("https://zoom.us/j/1");
    expect(joinLink({ mode: "now", minutes: 50, event })).toBe("https://zoom.us/j/1");
  });

  it("needs a safe link", () => {
    expect(joinLink({ mode: "now", minutes: 5, event: {} })).toBeNull();
    expect(joinLink({ mode: "now", minutes: 5, event: { meetingLink: "https://example.com/call" } })).toBeNull();
    expect(joinLink(null)).toBeNull();
  });
});

it("treats fields as typing targets", () => {
  expect(isTypingTarget({ tagName: "input" })).toBe(true);
  expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
  expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
  expect(isTypingTarget(null)).toBe(false);
});

describe("joinTarget", () => {
  const deep = { name: "Deep work", start: 8.5, end: 11 };
  const standup = { name: "Standup", start: 11, end: 11.25, meetingLink: "https://zoom.us/j/1" };
  const crit = { name: "Crit", start: 13, end: 14, meetingLink: "https://meet.google.com/x" };

  it("offers the next call ten minutes ahead, even while another event is under way", () => {
    expect(joinTarget([deep, standup, crit], 10.8)).toBeNull();
    expect(joinTarget([deep, standup, crit], 10.85, deep)?.event.name).toBe("Standup");
    expect(joinTarget([deep, standup, crit], 11.2, standup)?.link).toBe("https://zoom.us/j/1");
    expect(joinTarget([deep, standup, crit], 11.25)).toBeNull();
  });

  it("prefers the readout's own event, then the one starting last", () => {
    const other = { name: "Other", start: 10.5, end: 11.5, meetingLink: "https://teams.microsoft.com/l/y" };
    expect(joinTarget([other, standup], 10.95)?.event.name).toBe("Standup");
    expect(joinTarget([other, standup], 10.95, other)?.event.name).toBe("Other");
  });

  it("skips free, all-day and unsafe links", () => {
    expect(joinTarget([{ ...standup, free: true }], 11)).toBeNull();
    expect(joinTarget([{ ...standup, allDay: true }], 11)).toBeNull();
    expect(joinTarget([{ ...standup, meetingLink: "http://zoom.us/j/1" }], 11)).toBeNull();
  });
});
