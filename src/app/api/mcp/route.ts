import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { mcpAccess } from "@/lib/mcp/access";
import { handleRpc, PARSE_ERROR } from "@/lib/mcp/protocol";
import { MCP_SERVER, MCP_TOOLS } from "@/lib/mcp/tools";

/**
 * The dashboard's MCP server (Streamable HTTP, stateless, JSON answers). Read-only tools in
 * `lib/mcp/tools.ts`; who may call it in `lib/mcp/access.ts`. Nothing here is logged.
 */
export const dynamic = "force-dynamic";

/** Requests are a few hundred bytes; anything far bigger isn't an MCP client. */
const MAX_BODY = 64 * 1024;

function denied(request: Request): NextResponse | null {
  const access = mcpAccess(request.headers, {
    token: config.mcp.token,
    remote: config.mcp.remote,
    onVercel: Boolean(process.env.VERCEL),
  });
  if (access.ok) return null;
  return NextResponse.json(
    { error: access.error },
    {
      status: access.status,
      headers: access.status === 401 ? { "WWW-Authenticate": 'Bearer realm="morning-dashboard"' } : undefined,
    },
  );
}

export async function POST(request: Request) {
  const blocked = denied(request);
  if (blocked) return blocked;
  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Too large." }, { status: 413 });
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: PARSE_ERROR, message: "Invalid JSON." } }, { status: 400 });
  }
  const answer = await handleRpc(message, MCP_TOOLS, MCP_SERVER);
  if (answer === null) return new NextResponse(null, { status: 202 });
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
}

/** No server-to-client stream and no sessions: the transport's GET and DELETE are declined. */
function notAllowed(request: Request) {
  return denied(request) ?? new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
