import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { exchangeCode } from "@/lib/google/oauth";
import { googleErrorCode } from "@/lib/google/sign-in-help";
import { writeGoogleTokens } from "@/lib/google/tokens";
import { GOOGLE_RETURN_COOKIE as RETURN_COOKIE, GOOGLE_STATE_COOKIE as STATE_COOKIE } from "@/lib/oauth-cookies";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const jar = await cookies();
  // Settings → Connections when the sign-in started there; otherwise My day, as before.
  const home = new URL(jar.get(RETURN_COOKIE)?.value === "settings" ? "/settings/connections" : "/", url.origin);
  jar.delete(RETURN_COOKIE);

  if (error) {
    // Only a known code goes in the address, never Google's text; the page turns it into the fix.
    home.searchParams.set("google", `error:${googleErrorCode(error)}`);
    return NextResponse.redirect(home);
  }

  const expectedState = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    home.searchParams.set("google", "error:state_mismatch");
    return NextResponse.redirect(home);
  }

  try {
    const tokens = await exchangeCode(code);
    await writeGoogleTokens(tokens);
    home.searchParams.set("google", "connected");
  } catch (err) {
    console.error(`[dashboard] google · sign-in: ${googleErrorCode((err as Error).message)}`);
    home.searchParams.set("google", `error:${googleErrorCode((err as Error).message)}`);
  }

  return NextResponse.redirect(home);
}
