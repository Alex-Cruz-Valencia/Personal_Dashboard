import { NextResponse } from "next/server";
import { PROBE_MARKER } from "@/lib/protection";

export const dynamic = "force-dynamic";

/**
 * The protection check's target. Reaching it with no cookies means nothing stands in front of the
 * dashboard. It carries no data, only the marker.
 */
export function GET() {
  return NextResponse.json({ status: PROBE_MARKER }, { headers: { "cache-control": "no-store" } });
}
