import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { validLaterKey, validUntil } from "@/lib/later";
import { readLater, writeLater } from "@/lib/later-store";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * "Later" on a message row, remembered for every device: hide ids and return times only. It never
 * touches Gmail or Slack. Only a private deployment (Google or Composio connected) has a store; the
 * public demo fails closed and the browser keeps the snooze to itself.
 */

const available = () => features.google || features.composio;

export async function GET(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!available()) return NextResponse.json({ error: "Not available." }, { status: 400 });
  try {
    return NextResponse.json({ later: await readLater() }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Couldn't read." }, { status: 502 });
  }
}

/** `{ key, until }` snoozes a row until then; `{ key, until: null }` brings it back (undo, or dealt with). */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!available()) return NextResponse.json({ error: "Not available." }, { status: 400 });
  let body: { key?: unknown; until?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!validLaterKey(body.key)) return NextResponse.json({ error: "Invalid key" }, { status: 400 });
  const until = body.until === null ? null : validUntil(body.until, Date.now());
  if (body.until !== null && until === null) return NextResponse.json({ error: "Invalid time" }, { status: 400 });
  try {
    return NextResponse.json({ later: await writeLater(body.key, until) });
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
}
