/**
 * Service keys entered in Settings → Connections (Settings phase 2, DESIGN_LOG 2026-12-11). Pure:
 * which variables can be entered, how each value must look, which read-only check proves it works,
 * and when the forms are available at all. The store (`store.ts`) and the route use these rules.
 */

export const KEY_VARS = [
  "TODOIST_API_TOKEN",
  "HEVY_API_KEY",
  "NOTION_TOKEN",
  "NOTION_INTRAY_SOURCE",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL",
  "COMPOSIO_API_KEY",
  "COMPOSIO_SLACK_ACCOUNT",
  "COMPOSIO_WORK_GMAIL",
  "COMPOSIO_SCHOOL_GMAIL",
  "COMPOSIO_WORK_CALENDAR",
  "COMPOSIO_SCHOOL_CALENDAR",
] as const;
export type KeyVar = (typeof KEY_VARS)[number];

/** The read-only call that proves a value works before it's kept. Composio has none (its MCP endpoint is heavy). */
export type CheckId = "todoist" | "hevy" | "notion" | "ai";

export interface KeyField {
  label: string;
  /** A secret is a password field and is never shown again; an id or URL is plain text. */
  secret: boolean;
  check: CheckId | null;
  valid: (v: string) => boolean;
  /** Said when `valid` fails. */
  shape: string;
}

const TOKEN = /^[\x21-\x7e]{8,512}$/; // printable ASCII, no spaces
const ACCOUNT = /^[A-Za-z0-9_-]{2,100}$/;
const token = (shape = "That doesn't look like a key: 8–512 characters, no spaces."): Pick<KeyField, "valid" | "shape"> => ({ valid: (v) => TOKEN.test(v), shape });
const account: Pick<KeyField, "valid" | "shape"> = { valid: (v) => ACCOUNT.test(v), shape: "An account id is letters, numbers, - and _ (like slack_red-castle or ca_…)." };

/** https anywhere, plain http only to this machine. */
export function validBaseUrl(v: string): boolean {
  if (v.length > 300) return false;
  try {
    const u = new URL(v);
    if (u.username || u.password || u.search || u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

export const KEY_FIELDS: Record<KeyVar, KeyField> = {
  TODOIST_API_TOKEN: { label: "Todoist API token", secret: true, check: "todoist", ...token() },
  HEVY_API_KEY: { label: "Hevy API key", secret: true, check: "hevy", ...token() },
  NOTION_TOKEN: { label: "Notion integration token", secret: true, check: "notion", ...token() },
  NOTION_INTRAY_SOURCE: {
    label: "In-tray data source id",
    secret: false,
    check: "notion",
    valid: (v) => /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(v),
    shape: "A data source id is 32 hex characters, with or without dashes.",
  },
  LLM_BASE_URL: { label: "API base URL", secret: false, check: "ai", valid: validBaseUrl, shape: "An https:// address (http only for localhost), with no query or login in it." },
  LLM_API_KEY: { label: "API key", secret: true, check: "ai", ...token() },
  LLM_MODEL: { label: "Model id", secret: false, check: "ai", valid: (v) => /^[\w.:/@-]{1,100}$/.test(v), shape: "A model id is letters, numbers and . : / @ - _." },
  COMPOSIO_API_KEY: { label: "Composio Connect key", secret: true, check: null, ...token() },
  COMPOSIO_SLACK_ACCOUNT: { label: "Slack account id", secret: false, check: null, ...account },
  COMPOSIO_WORK_GMAIL: { label: "Work Gmail account id", secret: false, check: null, ...account },
  COMPOSIO_SCHOOL_GMAIL: { label: "School Gmail account id", secret: false, check: null, ...account },
  COMPOSIO_WORK_CALENDAR: { label: "Work calendar account id", secret: false, check: null, ...account },
  COMPOSIO_SCHOOL_CALENDAR: { label: "School calendar account id", secret: false, check: null, ...account },
};

export const isKeyVar = (v: unknown): v is KeyVar => typeof v === "string" && (KEY_VARS as readonly string[]).includes(v);

export type KeyRequest = { ok: true; set: Partial<Record<KeyVar, string>>; remove: KeyVar[] } | { ok: false; error: string };

/** `{ set: { NAME: value }, remove: [NAME] }` from the browser, checked field by field. */
export function parseKeyRequest(body: unknown): KeyRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Nothing to save." };
  const { set = {}, remove = [] } = body as { set?: unknown; remove?: unknown };
  if (!set || typeof set !== "object" || Array.isArray(set) || !Array.isArray(remove)) return { ok: false, error: "Nothing to save." };
  const out: Partial<Record<KeyVar, string>> = {};
  for (const [name, raw] of Object.entries(set)) {
    if (!isKeyVar(name)) return { ok: false, error: "That isn't a key this page can set." };
    if (typeof raw !== "string") return { ok: false, error: `${KEY_FIELDS[name].label}: enter a value.` };
    const v = raw.trim();
    if (!v) return { ok: false, error: `${KEY_FIELDS[name].label}: enter a value.` };
    if (!KEY_FIELDS[name].valid(v)) return { ok: false, error: `${KEY_FIELDS[name].label}: ${KEY_FIELDS[name].shape}` };
    out[name] = v;
  }
  const rm: KeyVar[] = [];
  for (const name of remove) {
    if (!isKeyVar(name)) return { ok: false, error: "That isn't a key this page can set." };
    if (name in out) return { ok: false, error: "A key can't be saved and removed at once." };
    if (!rm.includes(name)) rm.push(name);
  }
  if (!Object.keys(out).length && !rm.length) return { ok: false, error: "Nothing to save." };
  return { ok: true, set: out, remove: rm };
}

/** The checks a save needs, once each, in a fixed order. */
export function checksFor(names: readonly KeyVar[]): CheckId[] {
  const ids = new Set(names.map((n) => KEY_FIELDS[n].check).filter((c): c is CheckId => c !== null));
  return (["todoist", "hevy", "notion", "ai"] as const).filter((c) => ids.has(c));
}

/** The variables one check reads, so it can run with the effective values (new ones over saved/env). */
export function varsOfCheck(check: CheckId): KeyVar[] {
  return KEY_VARS.filter((v) => KEY_FIELDS[v].check === check);
}

/** 32 bytes, as base64 or hex. Anything else is no key at all (the forms stay off). */
export function parseSecretsKey(raw: string | undefined): Buffer | null {
  const v = raw?.trim();
  if (!v) return null;
  if (/^[0-9a-f]{64}$/i.test(v)) return Buffer.from(v, "hex");
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(v)) {
    const b = Buffer.from(v.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return b.length === 32 ? b : null;
  }
  return null;
}

export interface KeysAvailability {
  enabled: boolean;
  /** Why the forms are off, in words (null when on). */
  reason: string | null;
}

/** Fails closed: a secrets key always, and on Vercel an explicit switch, so the public demo never takes a key. */
export function keysAvailability(input: { secretsKey: boolean; onVercel: boolean; switchedOn: boolean; forceMock: boolean; storage: boolean }): KeysAvailability {
  if (input.forceMock) return { enabled: false, reason: "This deployment is held on sample data." };
  if (!input.secretsKey) return { enabled: false, reason: "To enter keys here, set DASHBOARD_SECRETS_KEY (32 random bytes, base64 or hex) in the environment." };
  if (input.onVercel && !input.switchedOn) return { enabled: false, reason: "Entering keys is off on this deployment. Set DASHBOARD_KEYS_IN_UI=true to turn it on." };
  if (input.onVercel && !input.storage) return { enabled: false, reason: "Saving keys on Vercel needs the dashboard's Redis (UPSTASH_REDIS_REST_URL / KV_REST_API_URL)." };
  return { enabled: true, reason: null };
}

/** Where each variable's value comes from, for the form. Never the value. */
export type KeySource = { from: "env" } | { from: "saved"; savedAt: number } | { from: "none" };

export function keySources(env: (name: KeyVar) => boolean, saved: Partial<Record<KeyVar, { savedAt: number }>>): Record<KeyVar, KeySource> {
  return Object.fromEntries(
    KEY_VARS.map((v) => [v, env(v) ? { from: "env" } : saved[v] ? { from: "saved", savedAt: saved[v]!.savedAt } : { from: "none" }]),
  ) as Record<KeyVar, KeySource>;
}
