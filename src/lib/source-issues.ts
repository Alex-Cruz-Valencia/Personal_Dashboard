/**
 * Every failed read the page makes becomes a `SourceIssue`: which service, what is missing
 * from the page because of it, why, and how to fix it. Nothing is allowed to fail quietly.
 * Pure (no server imports), so the page and tests can share it.
 */

import { googleErrorCode, googleErrorHelp } from "@/lib/google/sign-in-help";
import { missingLabelText, type MissingLabelError } from "@/lib/todo-label";

export type IssueService = "todoist" | "google" | "ical" | "composio" | "notion" | "weather" | "ai" | "store" | "hevy" | "fatsecret";

export type IssueKind =
  /** The credentials were refused: only the owner can fix it. */
  | "auth"
  /** Too many requests; it clears up on its own. */
  | "rate_limited"
  /** The service is down, slow or unreachable. */
  | "unavailable"
  /** Anything else. */
  | "error";

export interface SourceIssue {
  service: IssueService;
  kind: IssueKind;
  /** What's missing from the page, e.g. "Today's tasks", "Week ahead tasks". */
  what: string;
  /** Plain reason, e.g. "Todoist rejected the API token (401)". */
  reason: string;
  /** How to fix it, when there's something to do. */
  fix?: { text: string; href?: string; /** The setup guide's section on this cause. */ guide?: string };
}

const SERVICE_NAME: Record<IssueService, string> = {
  todoist: "Todoist",
  google: "Google",
  ical: "Your calendar link",
  composio: "Composio",
  notion: "Notion",
  weather: "The weather service",
  ai: "The AI service",
  store: "The dashboard's storage",
  hevy: "Hevy",
  fatsecret: "FatSecret",
};

/** "Todoist /tasks/filter responded 401" → 401. */
export function statusOf(message: string): number | null {
  const m = /\bresponded (\d{3})\b|\bHTTP (\d{3})\b|\banswered (\d{3})\b/.exec(message);
  const code = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN;
  return Number.isFinite(code) ? code : null;
}

function authFix(service: IssueService): SourceIssue["fix"] {
  switch (service) {
    case "todoist":
      return {
        text: "Get a new token in Todoist (Settings → Integrations → Developer) and update TODOIST_API_TOKEN, locally and in Vercel.",
        href: "https://app.todoist.com/app/settings/integrations/developer",
      };
    case "google":
      return { text: "Reconnect Google.", href: "/api/auth/google?return=settings" };
    case "ai":
      return { text: "Check LLM_API_KEY." };
    case "ical":
      return { text: "Copy the calendar's secret iCal address again (it changes when it's reset) and update ICAL_URLS." };
    case "hevy":
      return { text: "Check HEVY_API_KEY, locally and on your host." };
    case "fatsecret":
      return { text: "Connect the food diary again.", href: "/health/connect/fatsecret" };
    case "composio":
      return {
        text: "Check COMPOSIO_API_KEY, your Composio Connect key (Composio → Settings → API Key), locally and in Vercel, and that the account is still connected in Composio.",
        href: "https://platform.composio.dev",
      };
    case "notion":
      return {
        text: "Check NOTION_TOKEN (notion.so/my-integrations), locally and in Vercel, and that the in-tray database is shared with that integration (⋯ → Connections).",
        href: "https://www.notion.so/my-integrations",
      };
    default:
      return undefined;
  }
}

/** Turns whatever a read threw into a specific, fixable issue. */
export function classifyError(service: IssueService, what: string, err: unknown, { quiet = false }: { quiet?: boolean } = {}): SourceIssue {
  const name = SERVICE_NAME[service];
  const e = err as { name?: string; message?: string } | null;
  const message = typeof e?.message === "string" ? e.message : String(err);

  if (e?.name === "MissingLabelError") {
    const t = missingLabelText(err as MissingLabelError);
    return { service, kind: "error", what, reason: t.reason, fix: { text: t.fix } };
  }
  if (e?.name === "GoogleAuthError") {
    // invalid_grant: Testing-mode sign-ins end after 7 days. Otherwise never connected or no refresh token.
    if (/invalid_grant/.test(message)) {
      const help = googleErrorHelp("invalid_grant");
      return { service, kind: "auth", what, reason: help.reason, fix: { ...authFix("google")!, guide: help.guide } };
    }
    return { service, kind: "auth", what, reason: "Google's sign-in expired or was revoked", fix: authFix("google") };
  }
  if (service === "google" && /^Google token endpoint:/.test(message)) {
    // The app's own credentials (invalid_client and the like): one exact fix, never Google's text.
    const help = googleErrorHelp(googleErrorCode(message));
    return { service, kind: "auth", what, reason: help.reason, fix: { text: help.fix, href: help.guide } };
  }
  if (e?.name === "GoogleApiDisabledError") {
    const help = googleErrorHelp("service_disabled");
    return { service, kind: "auth", what, reason: help.reason, fix: { text: help.fix, href: help.guide } };
  }
  if (e?.name === "TimeoutError" || e?.name === "AbortError" || /timed? ?out|aborted/i.test(message)) {
    return { service, kind: "unavailable", what, reason: `${name} didn't answer in time`, fix: { text: "It will retry on the next refresh." } };
  }
  const status = statusOf(message);
  if (service === "notion" && status === 404) {
    // Notion answers 404 for anything the integration hasn't been given, not only for what's gone.
    return { service, kind: "auth", what, reason: "Notion can't see the in-tray database (404): it isn't shared with the integration", fix: authFix("notion") };
  }
  if (service === "ical" && (status === 404 || status === 410)) {
    // A secret address that was reset (or a typo) answers "not found", not "forbidden".
    return { service, kind: "auth", what, reason: `The calendar link wasn't found (${status}): the secret address may have been reset`, fix: authFix("ical") };
  }
  if (status === 401 || status === 403) {
    const credential = service === "ical" ? "the secret address" : service === "todoist" || service === "notion" ? "the API token" : service === "ai" || service === "composio" || service === "hevy" ? "the API key" : "the credentials";
    return { service, kind: "auth", what, reason: `${name} rejected ${credential} (${status})`, fix: authFix(service) };
  }
  if (status === 429) {
    return { service, kind: "rate_limited", what, reason: `${name} is rate-limiting requests (429)`, fix: { text: "It clears up on its own within a few minutes." } };
  }
  if (status != null && status >= 500) {
    return { service, kind: "unavailable", what, reason: `${name} is having problems (${status})`, fix: { text: "It will retry on the next refresh." } };
  }
  if (status != null) {
    return { service, kind: "error", what, reason: `${name} answered ${status}` };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|network/i.test(message)) {
    return { service, kind: "unavailable", what, reason: `Couldn't reach ${service === "ical" ? "your calendar link" : name}`, fix: { text: "Check the connection; it will retry on the next refresh." } };
  }
  // `quiet` (answers sent to the browser, like Connections' Test): never the raw error text.
  return { service, kind: "error", what, reason: quiet ? `${name} failed` : `${name} failed: ${message.slice(0, 120)}` };
}

/**
 * One line per service: what's missing and the shared cause. Several failures from one
 * service (tasks, week, Clarify) usually have the same root, so they're listed together.
 */
export interface IssueGroup {
  service: IssueService;
  kind: IssueKind;
  reason: string;
  whats: string[];
  fix?: SourceIssue["fix"];
}

const KIND_RANK: Record<IssueKind, number> = { auth: 0, error: 1, rate_limited: 2, unavailable: 3 };

export function groupIssues(issues: SourceIssue[]): IssueGroup[] {
  const byKey = new Map<string, IssueGroup>();
  for (const i of issues) {
    const key = `${i.service}|${i.reason}`;
    const g = byKey.get(key);
    if (g) {
      if (!g.whats.includes(i.what)) g.whats.push(i.what);
    } else {
      byKey.set(key, { service: i.service, kind: i.kind, reason: i.reason, whats: [i.what], fix: i.fix });
    }
  }
  return [...byKey.values()].sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]);
}

/** A short, log-safe line: no bodies, tokens or mail text. */
export function logLine(i: SourceIssue): string {
  return `[dashboard] ${i.service} · ${i.what}: ${i.reason}`;
}
