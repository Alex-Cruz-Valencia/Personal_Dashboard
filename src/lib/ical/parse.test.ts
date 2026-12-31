import { describe, expect, it } from "vitest";
import { dayBoundsUtc } from "@/lib/time";
import { eventsFromIcs, parseDuration, parseLine, parseRule, resolveZone, unescapeText, unfold, type Window } from "./parse";

const NY = "America/New_York";

function win(fromIso: string, toIso: string, tz = NY): Window {
  return { fromIso, toIso, fromMs: Date.parse(dayBoundsUtc(fromIso, tz).timeMin), toMs: Date.parse(dayBoundsUtc(toIso, tz).timeMax) };
}

const cal = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

/** "HH:MM" of an instant in New York. */
const nyTime = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const nyDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: NY }).format(new Date(iso));

describe("lines", () => {
  it("unfolds continuation lines and unescapes text", () => {
    expect(unfold("SUMMARY:Long\r\n  name\r\nX:1")).toEqual(["SUMMARY:Long name", "X:1"]);
    expect(unescapeText("a\\, b\\; c\\nd\\\\")).toBe("a, b; c\nd\\");
  });
  it("splits params at the first unquoted colon", () => {
    expect(parseLine('DTSTART;TZID="Odd:Zone";X=1:20261216T090000')).toEqual({ name: "DTSTART", params: { TZID: "Odd:Zone", X: "1" }, value: "20261216T090000" });
    expect(parseLine("garbage")).toBeNull();
  });
  it("reads durations", () => {
    expect(parseDuration("PT1H30M")).toBe(90 * 60_000);
    expect(parseDuration("P1D")).toBe(86_400_000);
    expect(parseDuration("P1W")).toBe(7 * 86_400_000);
    expect(parseDuration("nonsense")).toBeNull();
  });
});

describe("time zones", () => {
  it("accepts IANA, Windows names and path-prefixed ids; falls back otherwise", () => {
    expect(resolveZone("Europe/Paris", NY)).toBe("Europe/Paris");
    expect(resolveZone("Pacific Standard Time", NY)).toBe("America/Los_Angeles");
    expect(resolveZone("/mozilla.org/20070129_1/Europe/Berlin", NY)).toBe("Europe/Berlin");
    expect(resolveZone("Made Up Zone", NY)).toBe(NY);
    expect(resolveZone(undefined, NY)).toBe(NY);
  });
});

describe("single events", () => {
  it("reads a timed event with a TZID, a UTC one and a floating one", () => {
    const text = cal(
      ev("UID:a", "SUMMARY:Standup", "DTSTART;TZID=America/New_York:20261216T090000", "DTEND;TZID=America/New_York:20261216T091500"),
      ev("UID:b", "SUMMARY:Call", "DTSTART:20261216T200000Z", "DURATION:PT30M"),
      ev("UID:c", "SUMMARY:Floating", "DTSTART:20261216T140000", "DTEND:20261216T150000"),
      ev("UID:d", "SUMMARY:Paris", "DTSTART;TZID=Europe/Paris:20261216T170000", "DTEND;TZID=Europe/Paris:20261216T180000"),
    );
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY);
    const by = Object.fromEntries(out.map((e) => [e.summary, e]));
    expect(nyTime(by.Standup.start.dateTime!)).toBe("09:00");
    expect(nyTime(by.Standup.end.dateTime!)).toBe("09:15");
    expect(nyTime(by.Call.start.dateTime!)).toBe("15:00");
    expect(nyTime(by.Call.end.dateTime!)).toBe("15:30");
    expect(nyTime(by.Floating.start.dateTime!)).toBe("14:00");
    expect(nyTime(by.Paris.start.dateTime!)).toBe("11:00");
    expect(by.Standup.iCalUID).toBe("a");
  });

  it("reads all-day events, with an exclusive end, and leaves out ones outside the window", () => {
    const text = cal(
      ev("UID:h", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261216", "DTEND;VALUE=DATE:20261218"),
      ev("UID:o", "SUMMARY:One day", "DTSTART;VALUE=DATE:20261217"),
      ev("UID:x", "SUMMARY:Last week", "DTSTART;VALUE=DATE:20261201"),
    );
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-17"), NY);
    expect(out.map((e) => [e.summary, e.start.date, e.end.date])).toEqual([
      ["Holiday", "2026-12-16", "2026-12-18"],
      ["One day", "2026-12-17", "2026-12-18"],
    ]);
  });

  it("drops cancelled events, marks free ones and ignores alarm properties", () => {
    const text = cal(
      ev("UID:c", "SUMMARY:Gone", "STATUS:CANCELLED", "DTSTART:20261216T150000Z", "DTEND:20261216T160000Z"),
      ev(
        "UID:f",
        "SUMMARY:Free",
        "TRANSP:TRANSPARENT",
        "DTSTART:20261216T150000Z",
        "DTEND:20261216T160000Z",
        "BEGIN:VALARM",
        "SUMMARY:Alarm text",
        "TRIGGER:-PT10M",
        "END:VALARM",
      ),
    );
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ summary: "Free", transparency: "transparent" });
  });

  it("unescapes names and locations and skips events with no start", () => {
    const text = cal(ev("UID:n", "SUMMARY:Lunch\\, Sam", "LOCATION:Cafe\\; Main St", "DTSTART:20261216T170000Z"), ev("UID:z", "SUMMARY:No start"));
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY);
    expect(out.map((e) => [e.summary, e.location])).toEqual([["Lunch, Sam", "Cafe; Main St"]]);
  });
});

describe("recurrence", () => {
  it("expands a weekly BYDAY rule over the window only, from a start years ago", () => {
    const text = cal(ev("UID:w", "SUMMARY:Gym", "DTSTART;TZID=America/New_York:20200106T070000", "DTEND;TZID=America/New_York:20200106T080000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR"));
    // Wed 16 Dec 2026 … Tue 22 Dec 2026
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-22"), NY);
    expect(out.map((e) => nyDate(e.start.dateTime!))).toEqual(["2026-12-16", "2026-12-18", "2026-12-21"]);
    // Still 7am across the DST change since January 2020.
    expect(out.every((e) => nyTime(e.start.dateTime!) === "07:00")).toBe(true);
  });

  it("keeps the wall-clock time across a DST change", () => {
    const text = cal(ev("UID:d", "SUMMARY:Daily", "DTSTART;TZID=America/New_York:20260305T090000", "DURATION:PT1H", "RRULE:FREQ=DAILY"));
    const out = eventsFromIcs(text, win("2026-03-07", "2026-03-09"), NY);
    expect(out.map((e) => [nyDate(e.start.dateTime!), nyTime(e.start.dateTime!)])).toEqual([
      ["2026-03-07", "09:00"],
      ["2026-03-08", "09:00"],
      ["2026-03-09", "09:00"],
    ]);
  });

  it("honours INTERVAL, COUNT and UNTIL", () => {
    const text = cal(
      ev("UID:i", "SUMMARY:Every other day", "DTSTART:20261210T150000Z", "RRULE:FREQ=DAILY;INTERVAL=2"),
      ev("UID:c", "SUMMARY:Three times", "DTSTART:20261214T150000Z", "RRULE:FREQ=DAILY;COUNT=3"),
      ev("UID:u", "SUMMARY:Until Thursday", "DTSTART:20261214T150000Z", "RRULE:FREQ=DAILY;UNTIL=20261217T150000Z"),
    );
    const out = eventsFromIcs(text, win("2026-12-15", "2026-12-20"), NY);
    const days = (name: string) => out.filter((e) => e.summary === name).map((e) => nyDate(e.start.dateTime!));
    expect(days("Every other day")).toEqual(["2026-12-16", "2026-12-18", "2026-12-20"]);
    expect(days("Three times")).toEqual(["2026-12-15", "2026-12-16"]);
    expect(days("Until Thursday")).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
  });

  it("handles monthly ordinals, month days, BYSETPOS and yearly rules", () => {
    const text = cal(
      ev("UID:m", "SUMMARY:Second Tuesday", "DTSTART;VALUE=DATE:20260113", "RRULE:FREQ=MONTHLY;BYDAY=2TU"),
      ev("UID:l", "SUMMARY:Last weekday", "DTSTART;VALUE=DATE:20260130", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"),
      ev("UID:n", "SUMMARY:Last day", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1"),
      ev("UID:t", "SUMMARY:Thanksgiving", "DTSTART;VALUE=DATE:20201126", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=4TH"),
      ev("UID:b", "SUMMARY:Birthday", "DTSTART;VALUE=DATE:19900315", "RRULE:FREQ=YEARLY"),
    );
    const novDec = eventsFromIcs(text, win("2026-11-01", "2026-12-31"), NY);
    const days = (name: string) => novDec.filter((e) => e.summary === name).map((e) => e.start.date);
    expect(days("Second Tuesday")).toEqual(["2026-11-10", "2026-12-08"]);
    expect(days("Last weekday")).toEqual(["2026-11-30", "2026-12-31"]);
    expect(days("Last day")).toEqual(["2026-11-30", "2026-12-31"]);
    expect(days("Thanksgiving")).toEqual(["2026-11-26"]);
    const march = eventsFromIcs(text, win("2026-03-15", "2026-03-15"), NY);
    expect(march.map((e) => e.summary)).toEqual(["Birthday"]);
  });

  it("skips EXDATEs and replaces moved or cancelled occurrences", () => {
    const text = cal(
      ev(
        "UID:s",
        "SUMMARY:Sync",
        "DTSTART;TZID=America/New_York:20261201T100000",
        "DTEND;TZID=America/New_York:20261201T103000",
        "RRULE:FREQ=DAILY",
        "EXDATE;TZID=America/New_York:20261216T100000",
      ),
      // Thursday's moved to 2pm.
      ev("UID:s", "SUMMARY:Sync (moved)", "RECURRENCE-ID;TZID=America/New_York:20261217T100000", "DTSTART;TZID=America/New_York:20261217T140000", "DTEND;TZID=America/New_York:20261217T143000"),
      // Friday's cancelled.
      ev("UID:s", "SUMMARY:Sync", "STATUS:CANCELLED", "RECURRENCE-ID;TZID=America/New_York:20261218T100000", "DTSTART;TZID=America/New_York:20261218T100000"),
    );
    const out = eventsFromIcs(text, win("2026-12-15", "2026-12-19"), NY);
    expect(out.map((e) => [e.summary, nyDate(e.start.dateTime!), nyTime(e.start.dateTime!)]).sort()).toEqual([
      ["Sync (moved)", "2026-12-17", "14:00"],
      ["Sync", "2026-12-15", "10:00"],
      ["Sync", "2026-12-19", "10:00"],
    ]);
    // The moved one still says when it was first due, so a copy at the old time can be matched to it.
    const moved = out.find((e) => e.summary === "Sync (moved)");
    expect(nyTime(moved!.originalStartTime!.dateTime!)).toBe("10:00");
  });

  it("carries the revision, and no shared id for an event without a UID", () => {
    const text = cal(ev("UID:a", "SEQUENCE:3", "DTSTART:20261216T150000Z"), ev("SUMMARY:No id", "DTSTART:20261216T160000Z"));
    const out = eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY);
    expect(out.map((e) => [e.iCalUID, e.sequence, e.originalStartTime])).toEqual([["a", 3, undefined], [undefined, 0, undefined]]);
  });

  it("ignores rules it can't expand, keeping the first occurrence", () => {
    expect(parseRule("FREQ=HOURLY", NY)).toBeNull();
    const text = cal(ev("UID:h", "SUMMARY:Hourly", "DTSTART:20261216T150000Z", "RRULE:FREQ=HOURLY"));
    expect(eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY)).toHaveLength(1);
  });

  it("reads Outlook's Windows zone names", () => {
    const text = cal(ev("UID:o", "SUMMARY:West", 'DTSTART;TZID="Pacific Standard Time":20261216T090000', 'DTEND;TZID="Pacific Standard Time":20261216T100000'));
    const [e] = eventsFromIcs(text, win("2026-12-16", "2026-12-16"), NY);
    expect(nyTime(e.start.dateTime!)).toBe("12:00");
  });
});
