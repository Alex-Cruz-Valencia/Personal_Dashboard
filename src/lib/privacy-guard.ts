import "server-only";
import { NextResponse } from "next/server";
import { privacyRequested } from "./privacy";

/**
 * For routes that load details on demand: a 423 while privacy mode is on, else null. The page
 * already never asks in privacy mode; this is the second lock for an old tab or a stray request.
 */
export function rejectInPrivacy(request: Request): NextResponse | null {
  const on = privacyRequested({ cookie: request.headers.get("cookie"), referer: request.headers.get("referer") });
  return on ? NextResponse.json({ error: "Privacy mode is on. Turn it off to see details." }, { status: 423 }) : null;
}
