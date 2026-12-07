import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { withParams } from "@/lib/mcp/oauth";
import { approve, oauthConfig, takePending } from "@/lib/mcp/oauth-store";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * The Allow page's answer, on the private deployment. Allow makes a five-minute, one-time code and
 * sends the browser back to Claude; Don't allow sends back `access_denied`. Only the page itself
 * may post here, and the request it answers is used up either way.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (config.mcp.only || !oauthConfig()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  // A form post from the Allow page carries its Origin; anything else is turned away.
  if (!request.headers.get("origin")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;

  const form = new URLSearchParams(await request.text());
  const req = form.get("req") ?? "";
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(req)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  try {
    const pending = await takePending(req);
    if (!pending) return new NextResponse("This request has expired or was already answered.", { status: 410 });
    const state: Record<string, string> = pending.state ? { state: pending.state } : {};
    if (form.get("decision") !== "allow") return NextResponse.redirect(withParams(pending.redirectUri, { error: "access_denied", ...state }), 303);
    const code = await approve(pending);
    return NextResponse.redirect(withParams(pending.redirectUri, { code, ...state }), 303);
  } catch {
    console.error("[dashboard] store · MCP sign-in: couldn't record the answer");
    return new NextResponse("Sign-in is unavailable right now.", { status: 503 });
  }
}
