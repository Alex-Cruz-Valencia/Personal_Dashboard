import { NextResponse } from "next/server";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { saveCorrection } from "@/lib/llm/task-profile";
import { cleanCorrection } from "@/lib/llm/task-style";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * A Clarify suggestion the person changed before saving: kept as a correction the AI follows next
 * time (`taskStyleBlock`). Writes only to the dashboard's own private store; the public demo has
 * none and fails closed.
 */
export async function POST(request: Request) {
  if (!request.headers.get("origin")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist || isDemoMode() || forceMock) return NextResponse.json({ error: "Not available." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const correction = cleanCorrection(body, Date.now());
  // Nothing changed is not an error: there's simply nothing to learn.
  if (!correction) return NextResponse.json({ ok: true, kept: false });
  try {
    await saveCorrection(correction);
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, kept: true });
}
