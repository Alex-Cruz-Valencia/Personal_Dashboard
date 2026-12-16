import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { parseHighlightRequest } from "@/lib/highlight";
import { writeHighlight } from "@/lib/highlight-store";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * Pick (or clear) the day's one thing: `{ date, taskId, name }` or `{ date, clear: true }`.
 * Kept for every device; writes nothing to Todoist or the calendar. Without Todoist there's
 * nothing to pick, so the public demo fails closed.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) return NextResponse.json({ error: "Not available." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = parseHighlightRequest(body);
  if (!parsed) return NextResponse.json({ error: "Invalid highlight" }, { status: 400 });
  try {
    await writeHighlight(parsed.date, parsed.highlight);
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
