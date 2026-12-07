import { NextResponse } from "next/server";
import { parseAuthorize } from "@/lib/mcp/oauth";
import { oauthConfig, savePending } from "@/lib/mcp/oauth-store";

/**
 * Step one of Claude chat's sign-in, on the MCP deployment. Checks the request, keeps it for ten
 * minutes, and sends the browser to the Allow page on the private deployment, where Vercel's own
 * sign-in stands in front. Nothing is approved here.
 */
export const dynamic = "force-dynamic";

const plain = (text: string, status: number) => new NextResponse(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const s = oauthConfig();
  if (!s) return plain("Not found.", 404);
  const result = parseAuthorize(new URL(request.url).searchParams, s, Date.now());
  if (!result.ok) return "show" in result ? plain(result.show, 400) : NextResponse.redirect(result.redirect, 302);
  try {
    const id = await savePending(result.pending);
    const approve = new URL("/mcp/approve", s.approveOrigin);
    approve.searchParams.set("req", id);
    return NextResponse.redirect(approve, 302);
  } catch {
    console.error("[dashboard] store · MCP sign-in: couldn't save a request");
    return plain("Sign-in is unavailable right now.", 503);
  }
}
