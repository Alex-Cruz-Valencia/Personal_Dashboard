import { NextResponse } from "next/server";
import { SAMPLE_CALENDARS, sampleClarifyItems } from "@/lib/clarify-sample";
import { loadClarifyQueue } from "@/lib/clarify-queue";
import { config, forceMock, isDemoMode } from "@/lib/config";
import { resolveLocation } from "@/lib/location";
import { decimalHourInZone, isoDateInZone } from "@/lib/time";

/** What's waiting to be clarified (`loadClarifyQueue`), plus the calendars an event can go on. */
export async function GET() {
  const { timezone } = await resolveLocation();
  const todayIso = isoDateInZone(new Date(), timezone);
  const nowHour = decimalHourInZone(new Date(), timezone);
  if (forceMock || isDemoMode) {
    return NextResponse.json({ items: sampleClarifyItems(), todayIso, nowHour, todoLabel: config.google.todoLabel, calendars: SAMPLE_CALENDARS, issues: [], sample: true });
  }
  const { items, calendars, issues } = await loadClarifyQueue(timezone, todayIso, { calendars: true });
  return NextResponse.json({ items, todayIso, nowHour, todoLabel: config.google.todoLabel, calendars, issues });
}
