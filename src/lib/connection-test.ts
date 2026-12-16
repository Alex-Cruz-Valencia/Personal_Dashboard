import "server-only";
import { config } from "./config";
import { runTool } from "./composio/client";
import type { ReadRecord, SourceId } from "./connection-rows";
import { getFatSecretDay } from "./fatsecret/data";
import { googleFetch } from "./google/tokens";
import { icalLinks, readIcalLink } from "./ical/feed";
import { classifyError, type IssueService } from "./source-issues";
import { isoDateInZone } from "./time";

/**
 * Settings → Connections' "Test": one small read-only call per source, made on a click. It answers
 * with a record (worked, or the cause and fix in words) and never returns what the service sent:
 * no tokens, bodies, addresses or raw errors. Writes nothing to any service.
 */

const TIMEOUT_MS = 10_000;

async function status(url: string, headers: Record<string, string>, name: string): Promise<void> {
  const res = await fetch(url, { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`${name} responded ${res.status}`);
}

async function google(url: string, name: string): Promise<void> {
  const res = await googleFetch(url);
  await res.body?.cancel();
  if (!res.ok) throw new Error(`${name} responded ${res.status}`);
}

const CHECKS: Record<SourceId, { service: IssueService; run: (timezone: string) => Promise<unknown> }> = {
  calendar: { service: "google", run: () => google("https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1&fields=kind", "Google CalendarList") },
  // Every link, read fresh for today; a failure names no address.
  ical: {
    service: "ical",
    run: (tz) => {
      const today = isoDateInZone(new Date(), tz);
      return Promise.all(icalLinks().map((url) => readIcalLink(url, today, today, tz, true)));
    },
  },
  gmail: { service: "google", run: () => google("https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX?fields=id", "Gmail") },
  todoist: { service: "todoist", run: () => status("https://api.todoist.com/api/v1/projects?limit=1", { Authorization: `Bearer ${config.todoist.token}` }, "Todoist") },
  notion: {
    service: "notion",
    run: () => status(`https://api.notion.com/v1/data_sources/${encodeURIComponent(config.notion.intraySource ?? "")}`, { Authorization: `Bearer ${config.notion.token}`, "notion-version": "2025-09-03" }, "Notion"),
  },
  hevy: { service: "hevy", run: () => status("https://api.hevyapp.com/v1/workouts/count", { "api-key": config.hevy.apiKey ?? "", Accept: "application/json" }, "Hevy") },
  ai: { service: "ai", run: () => status(`${(config.llm.baseUrl ?? "").replace(/\/+$/, "")}/models`, { Authorization: `Bearer ${config.llm.apiKey}` }, "The AI service") },
  // No location is sent: any point answers if the service is up.
  weather: { service: "weather", run: () => status("https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&current=temperature_2m", {}, "Open-Meteo") },
  fatsecret: { service: "fatsecret", run: (tz) => getFatSecretDay(isoDateInZone(new Date(), tz)) },
  slack: { service: "composio", run: () => runTool("SLACK_SEARCH_MESSAGES", config.composio.slack ?? "", { query: "to:me", count: 1 }) },
  workMail: { service: "composio", run: () => runTool("GMAIL_GET_PROFILE", config.composio.workMail ?? "", {}) },
  schoolMail: { service: "composio", run: () => runTool("GMAIL_GET_PROFILE", config.composio.schoolMail ?? "", {}) },
  workCalendar: { service: "composio", run: () => calendarPeek(config.composio.workCalendar) },
  schoolCalendar: { service: "composio", run: () => calendarPeek(config.composio.schoolCalendar) },
};

function calendarPeek(account: string | undefined) {
  return runTool("GOOGLECALENDAR_EVENTS_LIST", account ?? "", { calendarId: "primary", timeMin: new Date().toISOString(), maxResults: 1, singleEvents: true, fields: "items(id)" });
}

/** Run one source's check. Never throws; a failure comes back as a record with the cause and fix. */
export async function testSource(id: SourceId, timezone: string): Promise<ReadRecord> {
  const check = CHECKS[id];
  try {
    await check.run(timezone);
    return { at: Date.now(), ok: true };
  } catch (err) {
    const issue = classifyError(check.service, "Test", err, { quiet: true });
    return { at: Date.now(), ok: false, detail: issue.reason, fix: issue.fix };
  }
}
