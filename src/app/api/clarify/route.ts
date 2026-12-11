import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { SAMPLE_CALENDARS, SAMPLE_NOTE_CHOICES, sampleClarifyItems } from "@/lib/clarify-sample";
import { loadClarifyQueue } from "@/lib/clarify-queue";
import { config, features, forceMock, isDemoMode } from "@/lib/config";
import { getNoteChoices } from "@/lib/notion/data";
import { classifyError, logLine } from "@/lib/source-issues";
import { resolveLocation } from "@/lib/location";
import { decimalHourInZone, isoDateInZone } from "@/lib/time";

/**
 * What's waiting to be clarified (`loadClarifyQueue`), plus the calendars an event can go on and,
 * when there are notes, the Notion types and projects a note can be filed under.
 */
export async function GET(request: Request) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const { timezone } = await resolveLocation();
  const todayIso = isoDateInZone(new Date(), timezone);
  const nowHour = decimalHourInZone(new Date(), timezone);
  if (forceMock || isDemoMode()) {
    return NextResponse.json({ items: sampleClarifyItems(), todayIso, nowHour, todoLabel: config.google.todoLabel, calendars: SAMPLE_CALENDARS, notion: SAMPLE_NOTE_CHOICES, issues: [], sample: true });
  }
  const { items, calendars, issues } = await loadClarifyQueue(timezone, todayIso, { calendars: true });
  let notion = null;
  if (features.notion && items.some((i) => i.kind === "note")) {
    notion = await getNoteChoices().catch((err) => {
      const issue = classifyError("notion", "Notion types and projects to file notes under", err);
      console.error(logLine(issue));
      issues.push(issue);
      return null;
    });
  }
  return NextResponse.json({ items, todayIso, nowHour, todoLabel: config.google.todoLabel, calendars, notion, issues });
}
