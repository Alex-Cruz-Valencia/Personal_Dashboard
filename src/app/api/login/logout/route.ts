import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/login";
import { rejectCrossSite } from "@/lib/request-guard";

/** Sign out: drops this browser's session cookie and lands on the login page. POST only, so a link elsewhere can't. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const res = NextResponse.redirect(new URL("/login?out=1", request.url), 303);
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
