import { NextResponse } from "next/server";
import { SAMPLE_CALENDARS, sampleClarifyItems } from "@/lib/clarify-sample";
import { config, features, forceMock, isDemoMode } from "@/lib/config";
import { listWritableCalendars } from "@/lib/google/calendar";
import { accountFor, getAccountTodo, todoLabelName } from "@/lib/composio/data";
import { getTodoThreads } from "@/lib/google/gmail";
import { resolveLocation } from "@/lib/location";
import { classifyError, logLine, type SourceIssue } from "@/lib/source-issues";
import { getInboxTasks } from "@/lib/tasks/todoist";
import { decimalHourInZone, isoDateInZone } from "@/lib/time";
import type { ClarifyItem } from "@/lib/types";

/**
 * What's waiting to be clarified: Inbox tasks and threads under the to-do label. Anything urgent
 * or already due comes first, then oldest first, so what's been sitting longest gets its turn.
 * A source that fails to load comes back as an issue saying which and why, never quietly left out.
 */
export async function GET() {
  const { timezone } = await resolveLocation();
  const todayIso = isoDateInZone(new Date(), timezone);
  const nowHour = decimalHourInZone(new Date(), timezone);
  if (forceMock || isDemoMode) {
    return NextResponse.json({ items: sampleClarifyItems(), todayIso, nowHour, todoLabel: config.google.todoLabel, calendars: SAMPLE_CALENDARS, issues: [], sample: true });
  }

  // Work and school inboxes, through Composio, when they're connected there.
  const accounts = (["work", "school"] as const).filter((c) => features.composio && accountFor(c));
  const [tasks, emails, calendars, ...accountMail] = await Promise.allSettled([
    features.todoist ? getInboxTasks(timezone) : Promise.resolve([]),
    features.google ? getTodoThreads() : Promise.resolve([]),
    // Which calendar an event goes on; without it, events go on the main one.
    features.google ? listWritableCalendars() : Promise.resolve([]),
    ...accounts.map((c) => getAccountTodo(c)),
  ]);
  const issues: SourceIssue[] = [];
  if (tasks.status === "rejected") issues.push(classifyError("todoist", "Inbox tasks", tasks.reason));
  if (emails.status === "rejected") issues.push(classifyError("google", `Emails labeled ${config.google.todoLabel}`, emails.reason));
  if (calendars.status === "rejected") issues.push(classifyError("google", "Calendars to add events to", calendars.reason));
  accountMail.forEach((r, i) => {
    if (r.status === "rejected") issues.push(classifyError("composio", `${accounts[i] === "work" ? "Work" : "School"} emails labeled ${todoLabelName(accounts[i])}`, r.reason));
  });
  for (const i of issues) console.error(logLine(i));

  const pressing = (i: ClarifyItem) => i.priority === 1 || Boolean(i.dueDate && i.dueDate <= todayIso);
  const items = [tasks, emails, ...accountMail]
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort((a, b) => Number(pressing(b)) - Number(pressing(a)) || a.addedAt - b.addedAt);
  return NextResponse.json({ items, todayIso, nowHour, todoLabel: config.google.todoLabel, calendars: calendars.status === "fulfilled" ? calendars.value : [], issues });
}
