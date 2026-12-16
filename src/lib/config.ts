/**
 * Central place for reading environment configuration and deciding which
 * integrations are wired up. Nothing here throws — a missing value just means
 * that slice falls back to mock data.
 */

import "server-only";
import { isKeyVar } from "./keys/fields";
import { savedValue } from "./keys/overlay";

function envStr(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

/**
 * The environment first; for a key that can be entered in Settings → Connections, then the saved
 * value (`lib/keys/`). Key fields below are getters, so a key saved a moment ago is read at once.
 */
function str(name: string): string | undefined {
  return envStr(name) ?? (isKeyVar(name) ? savedValue(name) : undefined);
}

/** True when the variable is set in the environment itself (it wins over a saved key). */
export const inEnvironment = (name: string): boolean => envStr(name) !== undefined;

function num(name: string): number | undefined {
  const v = str(name);
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export const config = {
  /** Shown in the greeting; falls back to the mock name. */
  userName: str("DASHBOARD_USER_NAME"),

  /** IANA timezone for "now", sunrise/sunset, event times. */
  timezone: str("DASHBOARD_TIMEZONE") ?? "America/Los_Angeles",

  /**
   * Fallback location for weather + daylight when the device hasn't shared
   * one (see `location.ts`). Defaults to San Francisco.
   */
  latitude: num("DASHBOARD_LATITUDE") ?? 37.7749,
  longitude: num("DASHBOARD_LONGITUDE") ?? -122.4194,
  hasExplicitLocation:
    num("DASHBOARD_LATITUDE") !== undefined &&
    num("DASHBOARD_LONGITUDE") !== undefined,

  /** The visible span of the day arc, in whole local hours. */
  arcFrom: num("DASHBOARD_ARC_FROM") ?? 6,
  arcTo: num("DASHBOARD_ARC_TO") ?? 22,

  /**
   * Read-only calendars from secret iCal addresses (Google "Secret address in iCal format", iCloud
   * public calendar, Outlook "publish"), comma-separated. Server-only: each address is a password to
   * its calendar, so it's never logged, shown or sent to the browser.
   */
  ical: {
    get urls() { return envStr("ICAL_URLS"); },
  },

  weather: {
    /**
     * Open-Meteo needs no key. It goes live automatically once any other
     * integration is configured, or immediately when this is set to "true".
     * Set to "false" to force the mock even then.
     */
    setting: str("DASHBOARD_WEATHER_ENABLED"),
  },

  todoist: {
    get token() { return str("TODOIST_API_TOKEN"); },
    /** Todoist filter query for "today's tasks". */
    filter: str("TODOIST_FILTER") ?? "(today | overdue)",
  },

  /** Hevy is read only here. Keep this key out of public/demo deployments. */
  hevy: {
    get apiKey() { return str("HEVY_API_KEY"); },
  },

  /** Application-level food database access; not permission to read a personal diary. */
  fatsecret: {
    consumerKey: str("FATSECRET_CONSUMER_KEY"),
    consumerSecret: str("FATSECRET_CONSUMER_SECRET"),
    redirectUri: str("FATSECRET_REDIRECT_URI") ?? `${str("DASHBOARD_BASE_URL") ?? "http://localhost:3000"}/api/auth/fatsecret/callback`,
    clientId: str("FATSECRET_CLIENT_ID"),
    clientSecret: str("FATSECRET_CLIENT_SECRET"),
  },

  google: {
    clientId: str("GOOGLE_CLIENT_ID"),
    clientSecret: str("GOOGLE_CLIENT_SECRET"),
    /** Must exactly match an authorized redirect URI in the Google console. */
    redirectUri:
      str("GOOGLE_REDIRECT_URI") ??
      `${str("DASHBOARD_BASE_URL") ?? "http://localhost:3000"}/api/auth/google/callback`,
    /**
     * The Google app is published or a Personal project, so its sign-in doesn't end after 7 days:
     * no "sign-in ends tomorrow" warning.
     */
    published: str("GOOGLE_OAUTH_PUBLISHED") === "true",
    /**
     * The agenda auto-discovers and merges every calendar this account can
     * see — including one shared from a different Google account —
     * without any extra OAuth consent (`calendar.readonly` already covers
     * anything shared with you). List specific calendars here (address or
     * id, comma-separated) to leave them out.
     */
    calendarExcludeIds:
      str("GOOGLE_CALENDAR_EXCLUDE_IDS")
        ?.split(",")
        .map((id) => id.trim())
        .filter(Boolean) ?? [],
    /**
     * Per-calendar color on the dashboard, overriding the calendar's own Google
     * color: `GOOGLE_CALENDAR_COLORS="Personal=banana,School=blueberry"`.
     * Keys are a calendar id or its legend name (case-insensitive); values are
     * a family from `src/lib/event-colors.ts`. Unknown families are ignored.
     */
    calendarColors: Object.fromEntries(
      (str("GOOGLE_CALENDAR_COLORS") ?? "")
        .split(",")
        .map((pair) => pair.split("=").map((s) => s.trim()))
        .filter(([k, v]) => k && v)
        .map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]),
    ) as Record<string, string>,
    /**
     * Gmail search for the personal inbox in Messages: what landed in the inbox itself in the last
     * 14 days, read or unread, leaving out what Gmail sorts into the Promotions and Social tabs
     * (2026-12-10; the 14-day window 2026-12-11, since un-archived mail from months ago filled the
     * list). Nothing else is filtered; `gmail.ts` shows the newest conversations and only flags bulk mail so
     * background AI triage can skip it. Work and school mail (Composio) take the whole inbox.
     */
    gmailQuery: str("GMAIL_QUERY") ?? "in:inbox -category:promotions -category:social newer_than:14d",
    /** Gmail label for mail that needs an action but hasn't been clarified (Clarify mode reads it). */
    todoLabel: str("GMAIL_TODO_LABEL") ?? "@@TO-DO",
  },

  /** Any OpenAI-compatible chat API (e.g. a campus or self-hosted one). Server-side only. */
  llm: {
    get baseUrl() { return str("LLM_BASE_URL"); },
    get apiKey() { return str("LLM_API_KEY"); },
    get model() { return str("LLM_MODEL"); },
  },

  /**
   * Composio: Slack, work and school Gmail, and their calendars, through accounts already connected
   * in the user's Composio project. Server-side only, never `NEXT_PUBLIC_`. Each account is its
   * Composio word id (e.g. "slack_red-castle") or connected-account id ("ca_…"); an unset one is
   * simply not shown. Reads, plus mark read / archive; nothing that sends (`lib/composio/allowlist.ts`).
   */
  composio: {
    get apiKey() { return str("COMPOSIO_API_KEY"); },
    get slack() { return str("COMPOSIO_SLACK_ACCOUNT"); },
    get workMail() { return str("COMPOSIO_WORK_GMAIL"); },
    get schoolMail() { return str("COMPOSIO_SCHOOL_GMAIL"); },
    get workCalendar() { return str("COMPOSIO_WORK_CALENDAR"); },
    get schoolCalendar() { return str("COMPOSIO_SCHOOL_CALENDAR"); },
    /** The to-do label in each of those inboxes, for Clarify; the personal one's name when unset. */
    workTodoLabel: str("COMPOSIO_WORK_TODO_LABEL"),
    schoolTodoLabel: str("COMPOSIO_SCHOOL_TODO_LABEL"),
  },

  /**
   * Notion: the in-tray Clarify reads, through an internal integration's token
   * (notion.so/my-integrations) that can see only the databases shared with it. Server-side only.
   * `intraySource` is the in-tray database's data source id (Notion → the database → ⋯ → Copy data
   * source id). Reads, property updates and trash only (`lib/notion/parse.ts`).
   */
  notion: {
    get token() { return str("NOTION_TOKEN"); },
    get intraySource() { return str("NOTION_INTRAY_SOURCE"); },
  },

  /**
   * The dashboard's own MCP server (`/api/mcp`), read-only. Fails closed: no token, no MCP.
   * Local-first: on Vercel it also needs `DASHBOARD_MCP_REMOTE=true`, so a token copied into a
   * deployment's env by accident doesn't open it to the internet.
   */
  mcp: {
    token: str("DASHBOARD_MCP_TOKEN"),
    /**
     * Optional second token that only ever gets the read tools, even with writes on: give it to
     * everyday clients so they never hold write power (`lib/mcp/access.ts`).
     */
    readToken: str("DASHBOARD_MCP_READ_TOKEN"),
    remote: str("DASHBOARD_MCP_REMOTE") === "true",
    /** Task writes (create, edit, complete, reopen). Off unless turned on; reads work either way. */
    writes: str("DASHBOARD_MCP_WRITES") === "true",
    /**
     * Set on the MCP-only deployment: it answers `/api/mcp`, its sign-in and metadata, and
     * nothing else (`proxy.ts`), so it can run without Vercel protection.
     */
    only: str("DASHBOARD_MCP_ONLY") === "true",
    /** Claude chat's connector (`lib/mcp/oauth.ts`): all four, on both deployments, or it's off. */
    oauth: {
      clientId: str("DASHBOARD_MCP_CLIENT_ID"),
      clientSecret: str("DASHBOARD_MCP_CLIENT_SECRET"),
      publicUrl: str("DASHBOARD_MCP_PUBLIC_URL"),
      approveUrl: str("DASHBOARD_MCP_APPROVE_URL"),
    },
  },

  anthropic: {
    apiKey: str("ANTHROPIC_API_KEY"),
    model: str("ANTHROPIC_MODEL") ?? "claude-opus-5",
  },
} as const;

// Getters: Todoist, the AI model, Composio, Notion and Hevy can change while the server runs (a key saved in Settings).
const todoist = () => Boolean(config.todoist.token);
const google = Boolean(config.google.clientId && config.google.clientSecret);
const anthropic = Boolean(config.anthropic.apiKey);
const ical = () => Boolean(config.ical.urls?.trim());

/** True when nothing at all is configured — pure reference-reproduction mode. */
export const isDemoMode = (): boolean =>
  !todoist() && !google && !anthropic && !ical() && config.weather.setting !== "true";

/** Force the frozen mock dataset even when integrations exist (for pixel checks). */
export const forceMock = process.env.DASHBOARD_FORCE_MOCK === "true";

export const features = {
  fatsecretDiary: !forceMock && Boolean(config.fatsecret.consumerKey && config.fatsecret.consumerSecret),
  fatsecret: !forceMock && Boolean(config.fatsecret.clientId && config.fatsecret.clientSecret),
  get hevy() { return !forceMock && Boolean(config.hevy.apiKey); },
  /**
   * The Health page exists only where it's set up: a health service (Hevy, FatSecret) or the owner's own
   * health preferences (`NEXT_PUBLIC_HEALTH_REST_DAYS` / `NEXT_PUBLIC_NUTRITION_GOALS`). Never in the demo
   * or a fresh copy.
   */
  get health() {
    if (forceMock) return false;
    const prefs = Boolean(process.env.NEXT_PUBLIC_HEALTH_REST_DAYS?.trim() || process.env.NEXT_PUBLIC_NUTRITION_GOALS?.trim());
    return features.hevy || features.fatsecret || features.fatsecretDiary || prefs;
  },
  get weather() {
    return !forceMock && config.weather.setting !== "false" && (config.weather.setting === "true" || todoist() || google || anthropic || ical());
  },
  get todoist() { return !forceMock && todoist(); },
  google: !forceMock && google,
  /** A calendar link (`ICAL_URLS`): read-only events, no Google sign-in. */
  get ical() { return !forceMock && ical(); },
  anthropic: !forceMock && anthropic,
  get llm() { return !forceMock && Boolean(config.llm.baseUrl && config.llm.apiKey && config.llm.model); },
  get composio() { return !forceMock && Boolean(config.composio.apiKey); },
  get notion() { return !forceMock && Boolean(config.notion.token && config.notion.intraySource); },
};
