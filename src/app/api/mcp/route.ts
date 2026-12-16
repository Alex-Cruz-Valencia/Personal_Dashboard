import { after, NextResponse } from "next/server";
import { config } from "@/lib/config";
import type { McpVia } from "@/lib/connections";
import { mcpAccess } from "@/lib/mcp/access";
import { logEntry, type McpLogEntry } from "@/lib/mcp/access-log";
import { appendMcpLog } from "@/lib/mcp/access-log-store";
import { recordMcpCall } from "@/lib/mcp/last-call";
import { challengeHeader } from "@/lib/mcp/oauth";
import { accessTokenOk, oauthConfig } from "@/lib/mcp/oauth-store";
import { handleRpc, PARSE_ERROR } from "@/lib/mcp/protocol";
import type { McpTool } from "@/lib/mcp/protocol";
import { MCP_SERVER, toolsFor } from "@/lib/mcp/tools";

/**
 * The dashboard's MCP server (Streamable HTTP, stateless, JSON answers). Read-only tools in
 * `lib/mcp/tools.ts`; who may call it in `lib/mcp/access.ts`. Each tool call goes in the access log
 * (`lib/mcp/access-log.ts`): time, tool, caller, ok or not, a task write's id; never arguments or results.
 */
export const dynamic = "force-dynamic";

/** Requests are a few hundred bytes; anything far bigger isn't an MCP client. */
const MAX_BODY = 64 * 1024;

type Caller = { via: McpVia };

/** Who's calling, or the response that turns them away. */
async function caller(request: Request): Promise<Caller | NextResponse> {
  const oauth = oauthConfig();
  const access = mcpAccess(request.headers, {
    token: config.mcp.token,
    readToken: config.mcp.readToken,
    oauth: Boolean(oauth),
    remote: config.mcp.remote,
    onVercel: Boolean(process.env.VERCEL),
  });
  if (access.ok === true) return { via: access.via };
  if (access.ok === "check") {
    try {
      if (await accessTokenOk(access.bearer)) return { via: "chat" };
    } catch {
      console.error("[dashboard] store · MCP sign-in: couldn't check a token");
      return NextResponse.json({ error: "Sign-in store unavailable." }, { status: 503 });
    }
  }
  const status = access.ok === false ? access.status : 401;
  return NextResponse.json(
    { error: access.ok === false ? access.error : "Missing or wrong token." },
    {
      status,
      // Claude chat reads where to sign in from here.
      headers: status === 401 ? { "WWW-Authenticate": oauth ? challengeHeader(oauth) : 'Bearer realm="morning-dashboard"' } : undefined,
    },
  );
}

export async function POST(request: Request) {
  const who = await caller(request);
  if (who instanceof NextResponse) return who;
  // Each tool reports how its call went, for the access log.
  let logged: McpLogEntry | null = null;
  const tools = toolsFor(who.via).map((t) => watched(t, who.via, (e) => (logged = e)));
  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Too large." }, { status: 413 });
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: PARSE_ERROR, message: "Invalid JSON." } }, { status: 400 });
  }
  const answer = await handleRpc(message, tools, MCP_SERVER);
  // The Connections window shows when Claude last used a tool: only its name and the time.
  const called = calledTool(message, tools);
  if (called) after(() => recordMcpCall(called, who.via).catch(() => console.error("[dashboard] store · MCP last call: couldn't save")));
  const entry = logged as McpLogEntry | null;
  if (entry) after(() => appendMcpLog(entry).catch(() => console.error("[dashboard] store · MCP access log: couldn't save")));
  if (answer === null) return new NextResponse(null, { status: 202 });
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
}

/** The same tool, telling `report` how its call went: only what `logEntry` keeps. */
function watched(tool: McpTool, via: McpVia, report: (e: McpLogEntry) => void): McpTool {
  const write = tool.annotations?.readOnlyHint === false;
  return {
    ...tool,
    run: async (args) => {
      try {
        const result = await tool.run(args);
        report(logEntry({ at: Date.now(), tool: tool.name, via, ok: true, write, args, result }));
        return result;
      } catch (err) {
        report(logEntry({ at: Date.now(), tool: tool.name, via, ok: false, write, args, result: null }));
        throw err;
      }
    },
  };
}

/** The name of a known tool this request calls, if it is a tools/call. */
function calledTool(message: unknown, tools: { name: string }[]): string | null {
  const m = message as { method?: unknown; params?: { name?: unknown } } | null;
  if (!m || m.method !== "tools/call" || typeof m.params?.name !== "string") return null;
  const name = m.params.name;
  return tools.some((t) => t.name === name) ? name : null;
}

/** No server-to-client stream and no sessions: the transport's GET and DELETE are declined. */
async function notAllowed(request: Request) {
  const who = await caller(request);
  return who instanceof NextResponse ? who : new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
