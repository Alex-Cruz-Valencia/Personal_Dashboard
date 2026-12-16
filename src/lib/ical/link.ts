/**
 * The calendar link's pure parts: reading `ICAL_URLS`, checking an address, and reading a response
 * body with a size cap. Tested directly. Errors here never contain the address: a secret iCal
 * link is as good as a password to that calendar, and error text reaches logs and the page.
 */

/** A feed this large isn't one person's calendar; stop reading rather than stall the page. */
export const MAX_ICS_BYTES = 5 * 1024 * 1024;

/** `ICAL_URLS="https://…, webcal://…"` → the addresses, trimmed, empty ones dropped. */
export function icalUrls(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** webcal:// is https:// with a different name; anything but http(s) is refused. */
export function fetchableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.replace(/^webcals?:\/\//i, "https://"));
  } catch {
    throw new Error("The calendar link isn't a valid address");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("The calendar link must start with https://");
  return url;
}

/** The body as text, refusing more than `max` bytes. */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max = MAX_ICS_BYTES): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new Error(`The calendar link returned more than ${Math.round(max / 1024 / 1024)} MB`);
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** Does this text look like an iCalendar file at all (and not, say, a sign-in page)? */
export function looksLikeIcs(text: string): boolean {
  return /^﻿?\s*BEGIN:VCALENDAR/i.test(text);
}

/** "Calendar link", or "Calendar link 2" when there are several, for issues and logs (never the address). */
export function linkLabel(index: number, total: number): string {
  return total > 1 ? `Calendar link ${index + 1}` : "Calendar link";
}
