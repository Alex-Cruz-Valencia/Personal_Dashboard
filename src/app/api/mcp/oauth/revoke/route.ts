import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { oauthConfig, revokeGrant } from "@/lib/mcp/oauth-store";
import { rejectCrossSite } from "@/lib/request-guard";

/** Disconnect Claude chat (the Connections window): its tokens stop working at once. */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (config.mcp.only || !oauthConfig()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    await revokeGrant();
    return NextResponse.json({ ok: true });
  } catch {
    console.error("[dashboard] store · MCP sign-in: couldn't disconnect");
    return NextResponse.json({ error: "Couldn't disconnect; try again." }, { status: 503 });
  }
}
