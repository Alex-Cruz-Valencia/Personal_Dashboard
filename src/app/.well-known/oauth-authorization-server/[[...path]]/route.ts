import { NextResponse } from "next/server";
import { authServerMetadata } from "@/lib/mcp/oauth";
import { oauthConfig } from "@/lib/mcp/oauth-store";

/** RFC 8414 metadata for Claude chat's sign-in; 404 when it isn't set up. */
export const dynamic = "force-dynamic";

export function GET() {
  const s = oauthConfig();
  if (!s) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json(authServerMetadata(s), { headers: { "Cache-Control": "no-store" } });
}
