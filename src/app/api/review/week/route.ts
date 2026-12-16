import { NextResponse } from "next/server";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { resolveLocation } from "@/lib/location";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { classifyError, logLine } from "@/lib/source-issues";
import { getCompletedSince } from "@/lib/tasks/todoist";
import { isoDateInZone } from "@/lib/time";
import { weekStartIso, type CompletedTask } from "@/lib/weekly-review";

/**
 * The weekly review's one extra read: tasks completed since Monday, from Todoist. Read-only and
 * loaded when the review opens, never on the page render. Everything else the review shows (overdue
 * tasks, the week strip, the Clarify count) is already on the page.
 */
export async function GET(request: Request) {
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const { timezone } = await resolveLocation();
  const since = weekStartIso(isoDateInZone(new Date(), timezone));
  if (forceMock || isDemoMode()) return NextResponse.json({ since, completed: sampleCompleted(since), sample: true });
  if (!features.todoist) return NextResponse.json({ since, completed: null, issue: null });
  try {
    return NextResponse.json({ since, completed: await getCompletedSince(since, timezone) });
  } catch (err) {
    const issue = classifyError("todoist", "This week's completed tasks", err);
    console.error(logLine(issue));
    return NextResponse.json({ since, completed: null, issue });
  }
}

function sampleCompleted(since: string): CompletedTask[] {
  const on = (n: number) => {
    const d = new Date(`${since}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return [
    { id: "s1", name: "Send the quarterly numbers", day: on(3), project: "Work", projectColor: "#C77100" },
    { id: "s2", name: "Book the dentist", day: on(2), project: "Home", projectColor: "#369307" },
    { id: "s3", name: "Review the onboarding draft", day: on(1), project: "Work", projectColor: "#C77100" },
    { id: "s4", name: "Water the plants", day: on(0), project: "Home", projectColor: "#369307" },
  ];
}
