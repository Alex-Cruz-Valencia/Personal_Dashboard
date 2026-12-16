import "server-only";
import { config, features, forceMock, inEnvironment, isDemoMode } from "./config";
import { keySources, type KeysAvailability, type KeyVar } from "./keys/fields";
import { keysStatus, savedTimes, syncKeys } from "./keys/store";
import { readRecords } from "./connection-record";
import { buildRows, googleAccount, type SourceId, type SourceRow } from "./connection-rows";
import { ago, mcpStatus, versionInfo, type ConnectionKey, type McpStatus, type VersionInfo } from "./connections";
import { diaryConfigured } from "./fatsecret/data";
import { readDiaryTokens } from "./fatsecret/token-store";
import { readGoogleTokens } from "./google/tokens";
import { readMcpLastCall, storeKind } from "./mcp/last-call";
import { oauthConfig, readGrant } from "./mcp/oauth-store";
import { firstRunSteps, type FirstRunStep } from "./first-run";
import { loginConfig } from "./login";
import type { Protection } from "./protection";
import { checkProtection, requestProto } from "./protection-check";

export interface ConnectionsSettings {
  rows: SourceRow[];
  google: ReturnType<typeof googleAccount>;
  demo: boolean;
  /** Keys entered here: whether the forms are on, and per variable where its value comes from (never the value). */
  keys: KeysView;
  /** "Get started": the core steps and whether each works yet. */
  firstRun: FirstRunStep[];
  /** Whether the address is behind a sign-in; null when Google isn't set up (nothing to guard yet). */
  protection: Protection | null;
}

export interface KeysView extends KeysAvailability {
  vars: Record<KeyVar, { from: "env" | "none" } | { from: "saved"; when: string }>;
}

export interface AdvancedSettings {
  mcp: McpStatus;
  /** The built-in login, if on: Sign out lives here. */
  login: "off" | "password" | "proxy";
  storage: { kind: "redis" | "file"; problem: string | null };
  version: VersionInfo;
}

/** Read a store, turning a failure into null ("couldn't tell") instead of a thrown page. */
async function maybe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

/**
 * Settings → Connections. Cheap on purpose: configuration, whether an account is signed in (one
 * store read each) and what the last page render recorded. It never reads Gmail, Todoist or Hevy.
 */
export async function loadConnectionsSettings(
  off: readonly ConnectionKey[],
  request: { host: string | null; headers: Headers; recheck: boolean },
): Promise<ConnectionsSettings> {
  await syncKeys();
  const demo = forceMock || isDemoMode();
  const configured: Record<SourceId, boolean> = {
    todoist: features.todoist,
    calendar: features.google,
    gmail: features.google,
    slack: features.composio && Boolean(config.composio.slack),
    workMail: features.composio && Boolean(config.composio.workMail),
    schoolMail: features.composio && Boolean(config.composio.schoolMail),
    workCalendar: features.composio && Boolean(config.composio.workCalendar),
    schoolCalendar: features.composio && Boolean(config.composio.schoolCalendar),
    weather: features.weather,
    ai: features.llm,
    hevy: features.hevy,
    fatsecret: features.fatsecretDiary && diaryConfigured(),
    notion: features.notion,
  };
  const [google, fatsecret, protection] = await Promise.all([
    configured.calendar && !demo ? maybe(readGoogleTokens().then((t) => t != null)) : Promise.resolve(false),
    configured.fatsecret && !demo ? maybe(readDiaryTokens().then((t) => t != null)) : Promise.resolve(false),
    configured.calendar && !demo
      ? checkProtection({ host: request.host, proto: requestProto(request.headers, process.env.VERCEL ? "https" : "http"), force: request.recheck })
      : Promise.resolve(null),
  ]);
  const rows = buildRows({ configured, off, records: readRecords(), googleSignedIn: google, fatsecretSignedIn: fatsecret, demo, now: Date.now() });
  const now = Date.now();
  const sources = keySources(inEnvironment, savedTimes());
  const vars = Object.fromEntries(
    Object.entries(sources).map(([k, v]) => [k, v.from === "saved" ? { from: "saved", when: ago(v.savedAt, now) } : { from: v.from }]),
  ) as KeysView["vars"];
  const account = demo ? "unavailable" : googleAccount(rows, configured.calendar, google);
  const firstRun = firstRunSteps({ rows, google: account, storage: storeKind(), hosted: Boolean(process.env.VERCEL) });
  return { rows, google: account, demo, keys: { ...keysStatus(), vars }, firstRun, protection };
}

/** Settings → About & advanced: the version, storage and the MCP server. */
export async function loadAdvancedSettings(): Promise<AdvancedSettings> {
  const chatOn = Boolean(oauthConfig());
  let problem: string | null = null;
  const [last, grant] = await Promise.all([
    config.mcp.token || chatOn ? readMcpLastCall().catch(() => ((problem = "Couldn't read the dashboard's storage"), null)) : Promise.resolve(null),
    chatOn ? readGrant().catch(() => ((problem = "Couldn't read the dashboard's storage"), null)) : Promise.resolve(null),
  ]);
  return {
    mcp: mcpStatus({
      token: Boolean(config.mcp.token),
      remote: config.mcp.remote,
      onVercel: Boolean(process.env.VERCEL),
      writes: config.mcp.writes,
      last,
      now: Date.now(),
      chat: { configured: chatOn, since: grant?.createdAt ?? null },
    }),
    storage: { kind: storeKind(), problem },
    login: loginMode(),
    version: versionInfo(process.env),
  };
}

function loginMode(): AdvancedSettings["login"] {
  const cfg = loginConfig(process.env);
  return cfg.mode !== "on" ? "off" : cfg.password ? "password" : "proxy";
}
