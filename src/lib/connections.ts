import type { SourceIssue } from "./source-issues";

/**
 * The Connections window: every service the page reads, whether it's set up, whether this load
 * read it cleanly, and which ones you've turned off in this browser. Plus the dashboard's own MCP
 * server and which version is running. Pure, so it is tested directly.
 */

/** Services the page reads on load, each of which can be turned off per browser. */
export const CONNECTION_KEYS = ["todoist", "calendar", "ical", "gmail", "slack", "workMail", "schoolMail", "workCalendar", "schoolCalendar", "weather", "ai"] as const;
export type ConnectionKey = (typeof CONNECTION_KEYS)[number];

export const CONNECTION_NAMES: Record<ConnectionKey, string> = {
  todoist: "Todoist",
  calendar: "Google Calendar",
  ical: "Calendar link",
  gmail: "Gmail",
  slack: "Slack",
  workMail: "Work mail",
  schoolMail: "School mail",
  workCalendar: "Work calendar",
  schoolCalendar: "School calendar",
  weather: "Weather",
  ai: "AI model",
};

const WHAT_IT_DOES: Record<ConnectionKey, string> = {
  todoist: "Tasks, Clarify's Inbox",
  calendar: "Today, the week strip, events",
  ical: "Read-only events on Today and the week strip",
  gmail: "Replies, Waiting on, Clarify's to-do emails",
  slack: "Messages, through Composio",
  workMail: "Messages, through Composio",
  schoolMail: "Messages, through Composio",
  workCalendar: "Read-only events, through Composio",
  schoolCalendar: "Read-only events, through Composio",
  weather: "The top card's forecast",
  ai: "Suggestions, triage, drafts, Clarify",
};

/**
 * - working: set up, and this load read it without a problem
 * - ready: set up, but not read on load (the AI is only called when it's needed)
 * - problem: set up, and this load's read failed
 * - off: set up, and turned off in this browser
 * - missing: not set up on this deployment
 */
export type ConnectionState = "working" | "ready" | "problem" | "off" | "missing";

export interface Connection {
  key: ConnectionKey;
  name: string;
  does: string;
  state: ConnectionState;
  /** Why it's in that state, in a few words. */
  detail: string;
  fix?: SourceIssue["fix"];
}

/** Cookie value → the known keys, once each; anything else is dropped. */
export function cleanOff(raw: unknown): ConnectionKey[] {
  if (!Array.isArray(raw)) return [];
  return CONNECTION_KEYS.filter((k) => raw.includes(k));
}

/** Which connection a failed read belongs to, from the service and what was missing. */
export function issueConnection(issue: SourceIssue): ConnectionKey | "storage" | null {
  switch (issue.service) {
    case "todoist":
      return "todoist";
    case "weather":
      return "weather";
    case "ai":
      return "ai";
    case "store":
      return "storage";
    case "ical":
      return "ical";
    case "composio": {
      const w = issue.what.toLowerCase();
      if (w.startsWith("slack")) return "slack";
      if (w.startsWith("work mail")) return "workMail";
      if (w.startsWith("school mail")) return "schoolMail";
      if (w.startsWith("work calendar")) return "workCalendar";
      if (w.startsWith("school calendar")) return "schoolCalendar";
      return null;
    }
    case "google":
      return /mail|email|waiting|to-do|label|repl/i.test(issue.what) ? "gmail" : "calendar";
    default:
      return null;
  }
}

/** Not read when the page loads; set up means ready, not proven working. */
const READ_ON_LOAD: Record<ConnectionKey, boolean> = { ...Object.fromEntries(CONNECTION_KEYS.map((k) => [k, true])), ai: false } as Record<ConnectionKey, boolean>;

export function buildConnections(input: { configured: Record<ConnectionKey, boolean>; off: readonly ConnectionKey[]; issues: SourceIssue[] }): Connection[] {
  const off = new Set(input.off);
  return CONNECTION_KEYS.map((key): Connection => {
    const base = { key, name: CONNECTION_NAMES[key], does: WHAT_IT_DOES[key] };
    if (!input.configured[key]) return { ...base, state: "missing", detail: "Not set up on this deployment" };
    if (off.has(key)) return { ...base, state: "off", detail: "Turned off in this browser" };
    const mine = input.issues.filter((i) => issueConnection(i) === key);
    if (mine.length) {
      const first = mine[0];
      const whats = [...new Set(mine.map((i) => i.what))].join(", ");
      return { ...base, state: "problem", detail: `${whats}: ${first.reason}`, fix: first.fix };
    }
    return READ_ON_LOAD[key] ? { ...base, state: "working", detail: "Read fine on this load" } : { ...base, state: "ready", detail: "Set up; called only when needed" };
  });
}

/** One word for the footer's dot: anything refused credentials beats anything else failing. */
export function connectionsHealth(list: Connection[], issues: SourceIssue[]): "ok" | "warn" | "bad" {
  const problems = list.filter((c) => c.state === "problem");
  if (problems.length && issues.some((i) => i.kind === "auth" && problems.some((c) => issueConnection(i) === c.key))) return "bad";
  return problems.length || issues.some((i) => issueConnection(i) === "storage") ? "warn" : "ok";
}

export interface McpCall {
  /** Epoch ms. */
  at: number;
  /** The tool's name; never its arguments. */
  tool: string;
  /** Claude Code with the local token, a client with the read-only token, or Claude chat through its sign-in. */
  via?: McpVia;
}

/** Who called the MCP: the main token, the read-only token, or Claude chat's sign-in. */
export type McpVia = "token" | "read" | "chat";

export interface ChatStatus {
  /** Signed in (a grant exists), or set up and waiting for you to connect from Claude. */
  state: "connected" | "waiting";
  /** Epoch ms of the Allow, when connected. */
  since: number | null;
  detail: string;
}

export interface McpStatus {
  state: "off" | "local-only" | "on";
  writes: boolean;
  last: McpCall | null;
  detail: string;
  /** Claude chat's connector, when its sign-in is set up on this deployment. */
  chat: ChatStatus | null;
}

/** "just now", "4 min ago", "3 h ago", "2 days ago". */
export function ago(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** The token line covers both tokens; Claude chat has its own. */
const usedBy = (last: McpCall | null, via: "token" | "chat", now: number) =>
  last && ((last.via ?? "token") === "chat" ? "chat" : "token") === via ? `last used ${ago(last.at, now)} (${last.tool})` : "not used yet";

/** Whether Claude can reach the dashboard's MCP server here, and when it last did. */
export function mcpStatus(input: {
  token: boolean;
  remote: boolean;
  onVercel: boolean;
  writes: boolean;
  /** `DASHBOARD_MCP_READ_TOKEN` is set: a second token that only reads. */
  readToken?: boolean;
  last: McpCall | null;
  now: number;
  chat?: { configured: boolean; since: number | null };
}): McpStatus {
  const { remote, onVercel, last, now } = input;
  const token = input.token || Boolean(input.readToken);
  // Writes need the main token; a read token alone can't make any.
  const writes = input.writes && input.token;
  const chat: ChatStatus | null = input.chat?.configured
    ? input.chat.since
      ? { state: "connected", since: input.chat.since, detail: `Connected ${ago(input.chat.since, now)}, read-only, ${usedBy(last, "chat", now)}` }
      : { state: "waiting", since: null, detail: "Set up; add the connector in Claude and press Allow" }
    : null;
  if (!token) return { state: "off", writes: false, last, detail: "Off: no DASHBOARD_MCP_TOKEN", chat };
  if (onVercel && !remote) return { state: "local-only", writes, last, detail: "Not reachable on this deployment (DASHBOARD_MCP_REMOTE isn't true)", chat };
  return { state: "on", writes, last, detail: `On, ${writes ? (input.readToken ? "task writes on (main token only; the read token reads)" : "task writes on") : "read-only"}, ${usedBy(last, "token", now)}`, chat };
}

export interface VersionInfo {
  /** The release version from package.json ("0.1.0"), or null when not passed. */
  app: string | null;
  /** Short commit, or null when running locally. */
  commit: string | null;
  /** "production", "preview", or "local". */
  env: string;
  message: string | null;
  url: string | null;
}

export function versionInfo(env: Record<string, string | undefined>, app: string | null = null): VersionInfo {
  const sha = env.VERCEL_GIT_COMMIT_SHA;
  if (!sha) return { app, commit: null, env: "local", message: null, url: null };
  const owner = env.VERCEL_GIT_REPO_OWNER;
  const slug = env.VERCEL_GIT_REPO_SLUG;
  return {
    app,
    commit: sha.slice(0, 7),
    env: env.VERCEL_ENV ?? "deployed",
    message: env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0].slice(0, 120) ?? null,
    url: owner && slug && /^[0-9a-f]{7,40}$/i.test(sha) ? `https://github.com/${owner}/${slug}/commit/${sha}` : null,
  };
}

/** Everything the Connections window shows. */
export interface ConnectionsView {
  list: Connection[];
  health: "ok" | "warn" | "bad";
  mcp: McpStatus;
  storage: { kind: "redis" | "file"; problem: string | null };
  version: VersionInfo;
}
