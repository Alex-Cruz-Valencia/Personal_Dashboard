import { describe, expect, it } from "vitest";
import { fetchableUrl, icalUrls, linkLabel, looksLikeIcs, readCapped } from "./link";

const stream = (...parts: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(new TextEncoder().encode(p));
      c.close();
    },
  });

describe("calendar link", () => {
  it("splits ICAL_URLS on commas and whitespace", () => {
    expect(icalUrls(" https://a.example/x.ics, webcal://b.example/y.ics \n")).toEqual(["https://a.example/x.ics", "webcal://b.example/y.ics"]);
    expect(icalUrls(undefined)).toEqual([]);
    expect(icalUrls("  ")).toEqual([]);
  });

  it("turns webcal into https and refuses other schemes, without echoing the address", () => {
    expect(fetchableUrl("webcal://p01-caldav.icloud.com/published/2/secret").href).toBe("https://p01-caldav.icloud.com/published/2/secret");
    expect(() => fetchableUrl("file:///etc/secret-path")).toThrow("must start with https://");
    try {
      fetchableUrl("not a url with-secret-token");
    } catch (e) {
      expect(String(e)).not.toContain("secret-token");
    }
  });

  it("reads a body under the cap and refuses one over it", async () => {
    expect(await readCapped(stream("BEGIN:", "VCALENDAR"))).toBe("BEGIN:VCALENDAR");
    await expect(readCapped(stream("x".repeat(600), "y".repeat(600)), 1000)).rejects.toThrow(/more than/);
    expect(await readCapped(null)).toBe("");
  });

  it("recognises an iCalendar file", () => {
    expect(looksLikeIcs("﻿BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(looksLikeIcs("<!doctype html><title>Sign in</title>")).toBe(false);
  });

  it("labels links without their address", () => {
    expect(linkLabel(0, 1)).toBe("Calendar link");
    expect(linkLabel(1, 3)).toBe("Calendar link 2");
  });
});
