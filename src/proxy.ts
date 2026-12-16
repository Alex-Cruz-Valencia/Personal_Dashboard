import { NextResponse, type NextRequest } from "next/server";
import { hostAllowed } from "@/lib/allowed-hosts";
import { gate, loginConfig, SESSION_COOKIE } from "@/lib/login";
import { mcpOnlyPath } from "@/lib/mcp/oauth";

/**
 * The MCP-only deployment (no Vercel protection) answers the MCP and its sign-in, never the
 * dashboard. Two locks: its own switch, and its public address. A request for the address Claude
 * chat uses is treated as MCP-only even if the switch was forgotten on that project.
 */
const mcpOnly = process.env.DASHBOARD_MCP_ONLY === "true";
const mcpHost = publicHost(process.env.DASHBOARD_MCP_PUBLIC_URL);

function publicHost(url: string | undefined): string | null {
  try {
    return url ? new URL(url).host.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** The optional built-in login, read once: env changes need a redeploy anyway. */
const login = loginConfig(process.env);

const extra = (process.env.ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

/** Every page and route, reads included: the same trick could otherwise read the dashboard. */
export function proxy(request: NextRequest) {
  const onMcpHost = mcpHost !== null && request.headers.get("host")?.toLowerCase() === mcpHost;
  if ((mcpOnly || onMcpHost) && !mcpOnlyPath(request.nextUrl.pathname)) return new NextResponse("Not found.", { status: 404 });
  if (!process.env.VERCEL && !hostAllowed(request.headers.get("host"), extra)) return new NextResponse("Not allowed.", { status: 403 });
  const { pathname, search } = request.nextUrl;
  const verdict = gate(
    login,
    {
      pathname,
      search,
      cookie: request.cookies.get(SESSION_COOKIE)?.value,
      headerValue: login.mode === "on" && login.header ? request.headers.get(login.header) : null,
    },
    mcpOnlyPath,
    Date.now(),
  );
  if (verdict.kind === "pass") return NextResponse.next();
  if (verdict.kind === "login") return NextResponse.redirect(new URL(verdict.to, request.url));
  const headers = { "cache-control": "no-store" };
  return pathname.startsWith("/api/")
    ? NextResponse.json({ error: verdict.message }, { status: verdict.status, headers })
    : new NextResponse(verdict.message, { status: verdict.status, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
}

export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" };
