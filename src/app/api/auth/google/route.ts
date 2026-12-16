import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { getAuthUrl } from "@/lib/google/oauth";
import { mayConnect } from "@/lib/protection";
import { checkProtection, requestProto } from "@/lib/protection-check";

// RETURN_COOKIE says where the callback lands: only ever one of a few fixed pages, never a URL from the request.
import { GOOGLE_RETURN_COOKIE as RETURN_COOKIE, GOOGLE_STATE_COOKIE as STATE_COOKIE } from "@/lib/oauth-cookies";

/** Kick off the Google OAuth consent flow. `?return=settings` comes back to Settings → Connections. */
export async function GET(request: Request) {
  if (!features.google) {
    return NextResponse.json(
      { error: "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to connect Google." },
      { status: 400 },
    );
  }

  // A hosted dashboard must be behind a sign-in before it holds your calendar and inbox (C55).
  const url = new URL(request.url);
  const protection = await checkProtection({ host: request.headers.get("host"), proto: requestProto(request.headers, url.protocol) });
  if (!mayConnect(protection)) return NextResponse.redirect(new URL("/settings/connections?google=unprotected", url), 303);

  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 } as const;
  jar.set(STATE_COOKIE, state, options);
  if (url.searchParams.get("return") === "settings") jar.set(RETURN_COOKIE, "settings", options);
  else jar.delete(RETURN_COOKIE);

  return NextResponse.redirect(getAuthUrl(state));
}
