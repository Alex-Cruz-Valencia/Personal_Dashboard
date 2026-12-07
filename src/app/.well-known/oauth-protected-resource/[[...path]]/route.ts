import { NextResponse } from "next/server";
import { protectedResourceMetadata } from "@/lib/mcp/oauth";
import { oauthConfig } from "@/lib/mcp/oauth-store";

/** RFC 9728, at the root and with the resource's path appended: Claude may ask either. */
export const dynamic = "force-dynamic";

export function GET() {
  const s = oauthConfig();
  if (!s) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json(protectedResourceMetadata(s), { headers: { "Cache-Control": "no-store" } });
}
