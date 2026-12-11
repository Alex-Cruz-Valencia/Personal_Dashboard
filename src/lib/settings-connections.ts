import "server-only";
import { config, features, forceMock, isDemoMode } from "./config";
import { readRecords } from "./connection-record";
import { buildRows, googleAccount, type SourceId, type SourceRow } from "./connection-rows";
import { mcpStatus, versionInfo, type ConnectionKey, type McpStatus, type VersionInfo } from "./connections";
import { diaryConfigured } from "./fatsecret/data";
import { readDiaryTokens } from "./fatsecret/token-store";
import { readGoogleTokens } from "./google/tokens";
import { readMcpLastCall, storeKind } from "./mcp/last-call";
import { oauthConfig, readGrant } from "./mcp/oauth-store";

export interface ConnectionsSettings {
  rows: SourceRow[];
  google: ReturnType<typeof googleAccount>;
  demo: boolean;
}

export interface AdvancedSettings {
  mcp: McpStatus;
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
export async function loadConnectionsSettings(off: readonly ConnectionKey[]): Promise<ConnectionsSettings> {
  const demo = forceMock || isDemoMode;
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
  const [google, fatsecret] = await Promise.all([
    configured.calendar && !demo ? maybe(readGoogleTokens().then((t) => t != null)) : Promise.resolve(false),
    configured.fatsecret && !demo ? maybe(readDiaryTokens().then((t) => t != null)) : Promise.resolve(false),
  ]);
  const rows = buildRows({ configured, off, records: readRecords(), googleSignedIn: google, fatsecretSignedIn: fatsecret, demo, now: Date.now() });
  return { rows, google: demo ? "unavailable" : googleAccount(rows, configured.calendar, google), demo };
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
    version: versionInfo(process.env),
  };
}
