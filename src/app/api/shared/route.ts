import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { rejectCrossSite } from "@/lib/request-guard";
import { parseWrites } from "@/lib/shared-state";
import { readShared, writeShared } from "@/lib/shared-state-store";

/**
 * Cross-device state (`lib/shared-state.ts`): rows marked read or made into tasks, hidden banners and
 * readouts, the review prompts' "Later", the closed day, Clarify skips. Ids, times and slot strings
 * only. It never touches Gmail, Slack or Google Calendar. Only a private deployment (something
 * connected) has a store; otherwise it fails closed and the browser keeps its copy to itself.
 */

const available = () => features.google || features.composio || features.todoist;

export async function GET(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!available()) return NextResponse.json({ error: "Not available." }, { status: 400 });
  try {
    return NextResponse.json(await readShared(), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Couldn't read." }, { status: 502 });
  }
}

/** `{ writes: [{ ns, id, v }] }`: v a return time or slot string, or null to take one back. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!available()) return NextResponse.json({ error: "Not available." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const writes = parseWrites(body, Date.now());
  if (!writes) return NextResponse.json({ error: "Invalid writes" }, { status: 400 });
  try {
    return NextResponse.json(await writeShared(writes));
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
}
