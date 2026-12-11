import "server-only";
import { config } from "../config";
import { KEY_FIELDS, varsOfCheck, type CheckId, type KeyVar } from "./fields";

/**
 * One read-only call per service, made with the new values before they're saved, so a key that
 * doesn't work is never kept. Answers in words; never echoes a value or a provider's body.
 */

const current: Record<KeyVar, () => string | undefined> = {
  TODOIST_API_TOKEN: () => config.todoist.token,
  HEVY_API_KEY: () => config.hevy.apiKey,
  NOTION_TOKEN: () => config.notion.token,
  NOTION_INTRAY_SOURCE: () => config.notion.intraySource,
  LLM_BASE_URL: () => config.llm.baseUrl,
  LLM_API_KEY: () => config.llm.apiKey,
  LLM_MODEL: () => config.llm.model,
  COMPOSIO_API_KEY: () => config.composio.apiKey,
  COMPOSIO_SLACK_ACCOUNT: () => config.composio.slack,
  COMPOSIO_WORK_GMAIL: () => config.composio.workMail,
  COMPOSIO_SCHOOL_GMAIL: () => config.composio.schoolMail,
  COMPOSIO_WORK_CALENDAR: () => config.composio.workCalendar,
  COMPOSIO_SCHOOL_CALENDAR: () => config.composio.schoolCalendar,
};

const NAMES: Record<CheckId, string> = { todoist: "Todoist", hevy: "Hevy", notion: "Notion", ai: "The AI model" };

async function get(url: string, headers: Record<string, string>): Promise<number> {
  const res = await fetch(url, { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10_000) });
  await res.body?.cancel();
  return res.status;
}

function said(check: CheckId, status: number): string | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401 || status === 403) return `${NAMES[check]} didn't accept it (${status}). Check the value and try again.`;
  if (status === 404) return check === "notion" ? "Notion can't see that data source (404): share the in-tray database with the integration, or check the id." : `${NAMES[check]} answered 404. Check the address.`;
  if (status === 429) return `${NAMES[check]} is rate-limiting right now (429). Try again in a minute.`;
  return `${NAMES[check]} answered ${status}, so it wasn't saved.`;
}

async function run(check: CheckId, v: Partial<Record<KeyVar, string>>): Promise<string | null> {
  switch (check) {
    case "todoist":
      return said(check, await get("https://api.todoist.com/api/v1/projects?limit=1", { Authorization: `Bearer ${v.TODOIST_API_TOKEN}` }));
    case "hevy":
      return said(check, await get("https://api.hevyapp.com/v1/workouts/count", { "api-key": v.HEVY_API_KEY!, Accept: "application/json" }));
    case "notion":
      return said(check, await get(`https://api.notion.com/v1/data_sources/${encodeURIComponent(v.NOTION_INTRAY_SOURCE!)}`, { Authorization: `Bearer ${v.NOTION_TOKEN}`, "notion-version": "2025-09-03" }));
    case "ai":
      return said(check, await get(`${v.LLM_BASE_URL!.replace(/\/+$/, "")}/models`, { Authorization: `Bearer ${v.LLM_API_KEY}` }));
  }
}

/**
 * Run each check with the new values over the ones in use now. Null when all pass, else the first
 * reason, in words. A check whose other half isn't set yet says what's missing.
 */
export async function checkKeys(checks: readonly CheckId[], next: Partial<Record<KeyVar, string>>): Promise<string | null> {
  for (const check of checks) {
    const vars = varsOfCheck(check);
    const v: Partial<Record<KeyVar, string>> = {};
    for (const name of vars) v[name] = next[name] ?? current[name]();
    const missing = vars.filter((name) => !v[name]);
    if (missing.length) return `Also enter ${missing.map((m) => KEY_FIELDS[m].label.toLowerCase()).join(" and ")}: ${NAMES[check]} needs ${vars.length > 2 ? "all three" : "both"} to work.`;
    try {
      const problem = await run(check, v);
      if (problem) return problem;
    } catch {
      return `Couldn't reach ${NAMES[check]} to check it, so it wasn't saved. Try again.`;
    }
  }
  return null;
}
