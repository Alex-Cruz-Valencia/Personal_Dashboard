import { ago, CONNECTION_KEYS, CONNECTION_NAMES, type ConnectionKey } from "./connections";
import type { SourceIssue } from "./source-issues";

/**
 * Settings → Connections: one row for every source the dashboard can read, across My day and
 * Health, with its status, when it was last read (if this server knows), what it powers and how
 * to connect it. Pure, so it is tested directly; the page gathers the inputs on the server.
 */

export type SourceId = ConnectionKey | "hevy" | "fatsecret" | "notion";
export const SOURCE_IDS: readonly SourceId[] = [...CONNECTION_KEYS, "hevy", "fatsecret", "notion"];

/** How a source gets connected. Phase 2 (keys entered in the app) would add a kind here. */
export type SetupKind =
  /** Only environment variables: shown by name, never by value. */
  | { kind: "env"; vars: readonly string[] }
  /** Env for the app, then an account sign-in in the browser. */
  | { kind: "signin"; vars: readonly string[]; account: "google" | "fatsecret" };

export interface SourceMeta {
  name: string;
  does: string;
  group: GroupId;
  setup: SetupKind;
  /** Has a per-browser on/off switch (only sources the page reads through `use` in dashboard-data). */
  switchable: boolean;
}

export type GroupId = "google" | "links" | "tasks" | "composio" | "health" | "other";
export const GROUPS: readonly { id: GroupId; title: string; blurb: string }[] = [
  { id: "google", title: "Google", blurb: "Your personal calendar and mail, through one Google sign-in." },
  { id: "links", title: "Calendar link", blurb: "Read-only events from a secret iCal address (Google, Apple or Outlook). No sign-in; the quick way to see your calendar." },
  { id: "tasks", title: "Tasks and notes", blurb: "" },
  { id: "composio", title: "Work and school, through Composio", blurb: "Accounts already connected in your Composio project. Read, mark read and archive only." },
  { id: "health", title: "Health", blurb: "Read on the Health page only." },
  { id: "other", title: "Weather and AI", blurb: "" },
];

const COMPOSIO = (v: string) => ({ kind: "env", vars: ["COMPOSIO_API_KEY", v] }) as const;

export const SOURCES: Record<SourceId, SourceMeta> = {
  calendar: { name: CONNECTION_NAMES.calendar, does: "Today, the week strip and event editing", group: "google", switchable: true, setup: { kind: "signin", account: "google", vars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] } },
  ical: { name: CONNECTION_NAMES.ical, does: "Read-only events on Today and the week strip", group: "links", switchable: true, setup: { kind: "env", vars: ["ICAL_URLS"] } },
  gmail: { name: CONNECTION_NAMES.gmail, does: "Messages, Waiting on and Clarify's to-do emails", group: "google", switchable: true, setup: { kind: "signin", account: "google", vars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] } },
  todoist: { name: CONNECTION_NAMES.todoist, does: "Tasks and Clarify's Inbox", group: "tasks", switchable: true, setup: { kind: "env", vars: ["TODOIST_API_TOKEN"] } },
  notion: { name: "Notion", does: "Clarify's notes in-tray, read when Clarify opens", group: "tasks", switchable: false, setup: { kind: "env", vars: ["NOTION_TOKEN", "NOTION_INTRAY_SOURCE"] } },
  slack: { name: CONNECTION_NAMES.slack, does: "Messages", group: "composio", switchable: true, setup: COMPOSIO("COMPOSIO_SLACK_ACCOUNT") },
  workMail: { name: CONNECTION_NAMES.workMail, does: "Messages and Clarify", group: "composio", switchable: true, setup: COMPOSIO("COMPOSIO_WORK_GMAIL") },
  schoolMail: { name: CONNECTION_NAMES.schoolMail, does: "Messages and Clarify", group: "composio", switchable: true, setup: COMPOSIO("COMPOSIO_SCHOOL_GMAIL") },
  workCalendar: { name: CONNECTION_NAMES.workCalendar, does: "Read-only events on Today", group: "composio", switchable: true, setup: COMPOSIO("COMPOSIO_WORK_CALENDAR") },
  schoolCalendar: { name: CONNECTION_NAMES.schoolCalendar, does: "Read-only events on Today", group: "composio", switchable: true, setup: COMPOSIO("COMPOSIO_SCHOOL_CALENDAR") },
  hevy: { name: "Hevy", does: "Training, routines and strength on Health", group: "health", switchable: false, setup: { kind: "env", vars: ["HEVY_API_KEY"] } },
  fatsecret: { name: "FatSecret", does: "Your food diary: today's nutrition on Health", group: "health", switchable: false, setup: { kind: "signin", account: "fatsecret", vars: ["FATSECRET_CONSUMER_KEY", "FATSECRET_CONSUMER_SECRET"] } },
  weather: { name: CONNECTION_NAMES.weather, does: "The forecast and the sky (Open-Meteo, no key)", group: "other", switchable: true, setup: { kind: "env", vars: ["DASHBOARD_WEATHER_ENABLED"] } },
  ai: { name: CONNECTION_NAMES.ai, does: "Suggestions, triage, drafts and Clarify", group: "other", switchable: true, setup: { kind: "env", vars: ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"] } },
};

/** What a page render last saw for a source, kept in this server's memory (`connection-record.ts`). */
export interface ReadRecord {
  /** Epoch ms of the render. */
  at: number;
  ok: boolean;
  /** Why it failed, when it did. */
  detail?: string;
  fix?: SourceIssue["fix"];
  /** For Hevy: when its data was last synced, epoch ms (may be older than `at` when cached). */
  syncedAt?: number | null;
  /** The last read that worked, epoch ms, kept through later failures. */
  lastOkAt?: number;
}

/** A new record over the old one: a failure keeps when it last worked. */
export function mergeRecord(prev: ReadRecord | undefined, next: ReadRecord): ReadRecord {
  if (next.ok) return { ...next, lastOkAt: next.at };
  const lastOkAt = prev ? (prev.ok ? prev.at : prev.lastOkAt) : undefined;
  return lastOkAt === undefined ? next : { ...next, lastOkAt };
}

/** Sources the Test button can check with one small read-only call. */
export function testable(row: Pick<SourceRow, "state">): boolean {
  return row.state === "working" || row.state === "ready" || row.state === "problem";
}

/**
 * - working: read fine on the last load this server saw
 * - ready: set up, but nothing has read it yet here (or it's only called when needed)
 * - signin: the app is set up, but no account is signed in
 * - problem: the last read failed
 * - off: turned off in this browser
 * - missing: not set up on this deployment
 * - demo: demo mode, sample data whatever is configured
 */
export type RowState = "working" | "ready" | "signin" | "problem" | "off" | "missing" | "demo";

export interface SourceRow {
  id: SourceId;
  name: string;
  does: string;
  group: GroupId;
  state: RowState;
  detail: string;
  /** "Read 4 min ago", when known. */
  lastRead: string | null;
  fix?: SourceIssue["fix"];
  setup: SetupKind;
  switchable: boolean;
}

export interface RowsInput {
  configured: Record<SourceId, boolean>;
  off: readonly ConnectionKey[];
  records: Partial<Record<SourceId, ReadRecord>>;
  /** Google: are tokens saved? null when the store couldn't be read. */
  googleSignedIn: boolean | null;
  /** FatSecret's diary: are account tokens saved? null when the store couldn't be read. */
  fatsecretSignedIn: boolean | null;
  /** Demo / forced-mock: nothing is read, whatever is configured. */
  demo: boolean;
  now: number;
}

/** Only called when needed, never on page load. */
const ON_DEMAND: ReadonlySet<SourceId> = new Set(["ai", "notion"]);

export function buildRows(input: RowsInput): SourceRow[] {
  const off = new Set<SourceId>(input.off);
  return SOURCE_IDS.map((id): SourceRow => {
    const meta = SOURCES[id];
    const base = { id, name: meta.name, does: meta.does, group: meta.group, setup: meta.setup, switchable: meta.switchable, lastRead: null };
    if (input.demo) return { ...base, state: "demo", detail: "Sample data in demo mode" };
    if (!input.configured[id]) return { ...base, state: "missing", detail: "Not set up on this deployment" };
    if (meta.setup.kind === "signin") {
      const signedIn = meta.setup.account === "google" ? input.googleSignedIn : input.fatsecretSignedIn;
      if (signedIn === null) return { ...base, state: "problem", detail: "Couldn't read the saved sign-in; check the dashboard's storage" };
      if (!signedIn) return { ...base, state: "signin", detail: meta.setup.account === "google" ? "Use Connect Google above to read it" : "Connect your food diary to read it" };
    }
    if (meta.switchable && off.has(id)) return { ...base, state: "off", detail: "Turned off in this browser" };
    const rec = input.records[id];
    if (!rec) {
      return ON_DEMAND.has(id)
        ? { ...base, state: "ready", detail: "Set up; called only when needed" }
        : { ...base, state: "ready", detail: `Set up; not read on this server yet. Open ${meta.group === "health" ? "Health" : "My day"} to check it.` };
    }
    const when = rec.syncedAt ? `Synced ${ago(rec.syncedAt, input.now)}` : `Read ${ago(rec.at, input.now)}`;
    if (!rec.ok) {
      const worked = rec.lastOkAt ? ` · last worked ${ago(rec.lastOkAt, input.now)}` : "";
      return { ...base, state: "problem", detail: rec.detail ?? "The last read failed", fix: rec.fix, lastRead: `Checked ${ago(rec.at, input.now)}${worked}` };
    }
    return { ...base, state: "working", detail: "Working", lastRead: when };
  });
}

/** Rows for one group, in `SOURCE_IDS` order. */
export function rowsIn(rows: readonly SourceRow[], group: GroupId): SourceRow[] {
  return rows.filter((r) => r.group === group);
}

/** The Google account's own state, for Connect / Reconnect / Disconnect at the head of its group. */
export function googleAccount(rows: readonly SourceRow[], configured: boolean, signedIn: boolean | null): "unavailable" | "connect" | "connected" | "reconnect" {
  if (!configured) return "unavailable";
  if (signedIn === false) return "connect";
  const google = rows.filter((r) => r.group === "google");
  if (signedIn === null || google.some((r) => r.state === "problem" && r.fix?.href?.startsWith("/api/auth/google"))) return "reconnect";
  return "connected";
}

/** The lines to paste into `.env.local`: names only, never values. */
export function envTemplate(vars: readonly string[]): string {
  return vars.map((v) => (v === "DASHBOARD_WEATHER_ENABLED" ? `${v}=true` : `${v}=`)).join("\n");
}

/** Turn this load's connection results into records (only sources it actually read). */
export function recordsFromLoad(list: readonly { key: ConnectionKey; state: string; detail: string; fix?: SourceIssue["fix"] }[], at: number): Partial<Record<SourceId, ReadRecord>> {
  const out: Partial<Record<SourceId, ReadRecord>> = {};
  for (const c of list) {
    if (c.state === "working") out[c.key] = { at, ok: true };
    else if (c.state === "problem") out[c.key] = { at, ok: false, detail: c.detail, fix: c.fix };
  }
  return out;
}

/** The Test button's request: one known source id, nothing else. */
export function parseTestRequest(body: unknown): SourceId | null {
  const id = (body as { id?: unknown } | null)?.id;
  return typeof id === "string" && (SOURCE_IDS as readonly string[]).includes(id) ? (id as SourceId) : null;
}
