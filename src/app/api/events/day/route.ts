import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { features, forceMock, isDemoMode } from "@/lib/config";
import type { BusySlot } from "@/lib/clarify-batch";
import { getAgenda } from "@/lib/google/calendar";
import { takesTime } from "@/lib/event-status";
import { resolveLocation } from "@/lib/location";

/**
 * What's booked on one day, for Clarify's conflict warning: names and times of timed events that
 * take up time (not all-day banners, not ones marked free). Read-only.
 */
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!DATE.test(date)) return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  // Demo mode: one sample meeting every afternoon, so the warning can be seen.
  if (forceMock || isDemoMode()) return NextResponse.json({ slots: [{ name: "Office hours", start: 15.5, end: 16.5 }] satisfies BusySlot[] });
  if (!features.google) return NextResponse.json({ slots: [] });
  try {
    const { timezone } = await resolveLocation();
    const events = await getAgenda(date, timezone);
    const slots: BusySlot[] = events.filter((e) => !e.allDay && takesTime(e)).map((e) => ({ name: e.name.slice(0, 80), start: e.start, end: e.end }));
    return NextResponse.json({ slots });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
