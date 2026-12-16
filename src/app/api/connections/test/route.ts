import { NextResponse } from "next/server";
import { forceMock, isDemoMode } from "@/lib/config";
import { recordSource } from "@/lib/connection-record";
import { parseTestRequest, SOURCES } from "@/lib/connection-rows";
import { testSource } from "@/lib/connection-test";
import { syncKeys } from "@/lib/keys/store";
import { resolveLocation } from "@/lib/location";
import { rejectCrossSite } from "@/lib/request-guard";
import { configuredSources } from "@/lib/settings-connections";

export const dynamic = "force-dynamic";

/** At most this many tests a minute on one server instance: each one calls a service. */
const PER_MINUTE = 20;
const recent: number[] = [];

/**
 * Settings → Connections' "Test" button: one small read-only call to one source, recorded so the
 * row shows its result and when it last worked. Only from the dashboard's own page; never in demo
 * mode; only for a source this deployment has set up. The answer is worked / the cause and fix in
 * words, never what the service sent, a token or a raw error.
 */
export async function POST(request: Request) {
  const foreign = rejectCrossSite(request);
  if (foreign) return foreign;
  if (forceMock || isDemoMode()) return NextResponse.json({ error: "Demo mode reads nothing." }, { status: 400 });

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    /* falls through to the bad request below */
  }
  const id = parseTestRequest(body);
  if (!id) return NextResponse.json({ error: "Unknown source." }, { status: 400 });

  await syncKeys();
  if (!configuredSources()[id]) return NextResponse.json({ error: `${SOURCES[id].name} isn't set up here.` }, { status: 400 });

  const now = Date.now();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= PER_MINUTE) return NextResponse.json({ error: "Too many tests in a minute; try again shortly." }, { status: 429 });
  recent.push(now);

  const result = await testSource(id, (await resolveLocation()).timezone);
  recordSource(id, result);
  return NextResponse.json({ ok: result.ok, detail: result.ok ? "Working" : result.detail, fix: result.ok ? undefined : result.fix });
}
