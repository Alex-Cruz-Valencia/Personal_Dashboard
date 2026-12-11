import { NextResponse } from "next/server";
import { forceMock, isDemoMode } from "@/lib/config";
import { cleanAiCorrection, weekScore } from "@/lib/llm/ai-feedback";
import { forgetAiCorrection, readAiCorrections, readAiScore, recordFeedback } from "@/lib/llm/ai-feedback-store";
import { resolveLocation } from "@/lib/location";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { rejectCrossSite } from "@/lib/request-guard";
import { isoDateInZone } from "@/lib/time";

/**
 * The AI's learning loop (`lib/llm/ai-feedback.ts`). POST { kept: n } counts suggestions taken as
 * they were; POST { source, item, suggested, chosen } keeps a correction the next prompts follow.
 * GET lists what's been learned and this week's score; DELETE { at, item } forgets one correction.
 * Writes only to the dashboard's own private store; the public demo has none and fails closed.
 */

const closed = () => isDemoMode() || forceMock;

async function today(): Promise<string> {
  const { timezone } = await resolveLocation();
  return isoDateInZone(new Date(), timezone);
}

export async function GET(request: Request) {
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  if (closed()) return NextResponse.json({ corrections: [], week: { kept: 0, total: 0 } });
  try {
    const [corrections, score, day] = await Promise.all([readAiCorrections(), readAiScore(), today()]);
    return NextResponse.json({ corrections, week: weekScore(score, day) });
  } catch {
    return NextResponse.json({ error: "Couldn't read what the AI has learned." }, { status: 502 });
  }
}

async function body(request: Request): Promise<Record<string, unknown> | NextResponse> {
  if (!request.headers.get("origin")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (closed()) return NextResponse.json({ error: "Not available." }, { status: 400 });
  const b = (await request.json().catch(() => null)) as unknown;
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  return b as Record<string, unknown>;
}

export async function POST(request: Request) {
  const b = await body(request);
  if (b instanceof NextResponse) return b;
  const kept = typeof b.kept === "number" && Number.isInteger(b.kept) ? Math.min(50, Math.max(0, b.kept)) : 0;
  const correction = kept ? null : cleanAiCorrection(b, Date.now());
  // A change that names nothing new is not an error: there's simply nothing to learn.
  if (!kept && !correction) return NextResponse.json({ ok: true, learned: false });
  try {
    await recordFeedback(await today(), kept, correction);
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, learned: Boolean(correction) });
}

export async function DELETE(request: Request) {
  const b = await body(request);
  if (b instanceof NextResponse) return b;
  if (typeof b.at !== "number" || typeof b.item !== "string") return NextResponse.json({ error: "Bad request." }, { status: 400 });
  try {
    await forgetAiCorrection(b.at, b.item);
  } catch {
    return NextResponse.json({ error: "Couldn't save." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
