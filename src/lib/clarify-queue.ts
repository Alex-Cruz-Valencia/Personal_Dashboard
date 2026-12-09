import "server-only";
import { accountFor, getAccountTodo, todoLabelName } from "@/lib/composio/data";
import { config, features } from "@/lib/config";
import { listWritableCalendars } from "@/lib/google/calendar";
import { getTodoThreads } from "@/lib/google/gmail";
import type { WritableCalendar } from "@/lib/llm/clarify-parse";
import { getInTray } from "@/lib/notion/data";
import { classifyError, logLine, type SourceIssue } from "@/lib/source-issues";
import { getInboxTasks } from "@/lib/tasks/todoist";
import type { ClarifyItem } from "@/lib/types";

/**
 * Everything waiting to be clarified: Inbox tasks, personal threads under the to-do label, and the
 * same in work and school mail through Composio, and notes waiting in the Notion in-tray. Anything urgent or already due comes first, then
 * oldest first. A source that fails comes back as an issue, never quietly left out. Shared by
 * Clarify's list route and the MCP's Saturday batch.
 */
export async function loadClarifyQueue(
  timezone: string,
  todayIso: string,
  { calendars = false } = {},
): Promise<{ items: ClarifyItem[]; calendars: WritableCalendar[]; issues: SourceIssue[] }> {
  const accounts = (["work", "school"] as const).filter((c) => features.composio && accountFor(c));
  const [tasks, emails, cals, notes, ...accountMail] = await Promise.allSettled([
    features.todoist ? getInboxTasks(timezone) : Promise.resolve([]),
    features.google ? getTodoThreads() : Promise.resolve([]),
    // Which calendar an event goes on; without it, events go on the main one.
    calendars && features.google ? listWritableCalendars() : Promise.resolve([]),
    features.notion ? getInTray() : Promise.resolve([]),
    ...accounts.map((c) => getAccountTodo(c)),
  ]);
  const issues: SourceIssue[] = [];
  if (tasks.status === "rejected") issues.push(classifyError("todoist", "Inbox tasks", tasks.reason));
  if (emails.status === "rejected") issues.push(classifyError("google", `Emails labeled ${config.google.todoLabel}`, emails.reason));
  if (notes.status === "rejected") issues.push(classifyError("notion", "Notes in the Notion in-tray", notes.reason));
  if (cals.status === "rejected") issues.push(classifyError("google", "Calendars to add events to", cals.reason));
  accountMail.forEach((r, i) => {
    if (r.status === "rejected") issues.push(classifyError("composio", `${accounts[i] === "work" ? "Work" : "School"} emails labeled ${todoLabelName(accounts[i])}`, r.reason));
  });
  for (const i of issues) console.error(logLine(i));

  const pressing = (i: ClarifyItem) => i.priority === 1 || Boolean(i.dueDate && i.dueDate <= todayIso);
  const items = [tasks, emails, notes, ...accountMail]
    .flatMap((r) => (r.status === "fulfilled" ? (r.value as ClarifyItem[]) : []))
    .sort((a, b) => Number(pressing(b)) - Number(pressing(a)) || a.addedAt - b.addedAt);
  return { items, calendars: cals.status === "fulfilled" ? (cals.value as WritableCalendar[]) : [], issues };
}
