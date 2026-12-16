import type { McpVia } from "@/lib/connections";

/**
 * The MCP access log: one entry per tool call to `/api/mcp`, shown in Settings → Connections as
 * "Claude · last 20 calls". Content-free by design: the time, the tool's name, who called (main
 * token, read-only token, Claude chat), whether it worked, and for a task write the task's id.
 * Never arguments, results, message keys or text. Kept 14 days. Pure, so the rules are tested;
 * storage is `access-log-store.ts`.
 */

export const LOG_KEEP_DAYS = 14;
export const LOG_KEEP_MS = LOG_KEEP_DAYS * 86_400_000;
/** Stored; far more than a day of normal use. */
export const LOG_MAX = 200;
/** Shown in Connections. */
export const LOG_SHOWN = 20;

export interface McpLogEntry {
  /** Epoch ms. */
  at: number;
  /** One of the server's own tool names. */
  tool: string;
  via: McpVia;
  ok: boolean;
  /** The tool changes something (a Todoist task or the suggestion store). */
  write?: true;
  /** The Todoist task a task write touched. */
  taskId?: string;
}

/** Todoist ids are short letters, digits, `-` and `_`; anything else isn't kept. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/;
const TOOL = /^[a-z_]{1,40}$/;
/** Tools whose task id is worth keeping: the ones that write to Todoist. */
const TASK_TOOLS = new Set(["create_task", "update_task", "complete_task", "reopen_task"]);

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** The id of the task a write touched: from the result for create_task, from its `id` argument otherwise. */
export function taskIdFor(tool: string, args: Record<string, unknown>, result: unknown): string | undefined {
  if (!TASK_TOOLS.has(tool)) return undefined;
  const id = tool === "create_task" ? (isObject(result) && isObject(result.created) ? result.created.id : undefined) : args.id;
  return typeof id === "string" && TASK_ID.test(id) ? id : undefined;
}

/** One entry, built only from what's allowed in. */
export function logEntry(input: { at: number; tool: string; via: McpVia; ok: boolean; write: boolean; args: Record<string, unknown>; result: unknown }): McpLogEntry {
  const entry: McpLogEntry = { at: input.at, tool: input.tool, via: input.via, ok: input.ok };
  if (input.write) entry.write = true;
  const taskId = input.ok && input.write ? taskIdFor(input.tool, input.args, input.result) : undefined;
  if (taskId) entry.taskId = taskId;
  return entry;
}

export function validLogEntry(v: unknown): v is McpLogEntry {
  if (!isObject(v)) return false;
  return (
    typeof v.at === "number" &&
    Number.isFinite(v.at) &&
    typeof v.tool === "string" &&
    TOOL.test(v.tool) &&
    (v.via === "token" || v.via === "read" || v.via === "chat") &&
    typeof v.ok === "boolean" &&
    (v.write === undefined || v.write === true) &&
    (v.taskId === undefined || (typeof v.taskId === "string" && TASK_ID.test(v.taskId)))
  );
}

/** Valid, inside the 14 days, newest first, at most `LOG_MAX`. */
export function pruneLog(entries: unknown[], now: number): McpLogEntry[] {
  return entries
    .filter(validLogEntry)
    .filter((e) => e.at > now - LOG_KEEP_MS && e.at <= now + 60_000)
    .sort((a, b) => b.at - a.at)
    .slice(0, LOG_MAX);
}

export function addToLog(entries: unknown[], entry: McpLogEntry, now: number): McpLogEntry[] {
  return pruneLog([entry, ...entries], now);
}

export interface LogRow {
  key: string;
  /** "Dec 16, 9:02 AM" in the viewer's time zone. */
  when: string;
  tool: string;
  /** "Claude Code", "Read-only token", "Claude chat". */
  who: string;
  kind: "read" | "write";
  ok: boolean;
  taskId: string | null;
}

const WHO: Record<McpVia, string> = { token: "Claude Code", read: "Read-only token", chat: "Claude chat" };

/** The last `LOG_SHOWN` entries as rows for Connections. */
export function logRows(entries: McpLogEntry[], timeZone: string, hour12 = true): LogRow[] {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12 });
  return entries.slice(0, LOG_SHOWN).map((e, i) => ({
    key: `${e.at}-${i}`,
    when: fmt.format(new Date(e.at)),
    tool: e.tool,
    who: WHO[e.via],
    kind: e.write ? "write" : "read",
    ok: e.ok,
    taskId: e.taskId ?? null,
  }));
}
