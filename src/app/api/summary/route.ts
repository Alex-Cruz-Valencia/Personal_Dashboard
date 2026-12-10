import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { getDaySummary } from "@/lib/anthropic/summary";
import { config, features } from "@/lib/config";
import { getDashboardData } from "@/lib/dashboard-data";
import { deterministicDayNote, WIND_DOWN_HOUR } from "@/lib/day-note";
import type { NoteStyle } from "@/lib/settings";
import type { AgendaEvent, Task, Weather } from "@/lib/types";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * Phase 5 — the daily summary note.
 *
 * GET  → regenerate the note from the current live dashboard data.
 * POST → generate a note from an explicit { nowHour, weather, tasks, agenda }
 *        body (used for previews / testing without touching real sources).
 */

export async function GET(request: Request) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  // Each hit can call the model, so another site mustn't be able to trigger it.
  const blocked = rejectCrossSite(request, { allowDirect: true });
  if (blocked) return blocked;
  const data = await getDashboardData();
  return NextResponse.json({
    note: data.dayNote,
    source: data.sources.summary,
    model: features.anthropic ? config.anthropic.model : null,
  });
}

interface SummaryBody {
  userName?: string;
  nowHour: number;
  weather: Weather;
  tasks: Task[];
  agenda: AgendaEvent[];
  /** Note voice (timely | gentle | plain) and end of day, as in ⚙ settings. */
  style?: NoteStyle;
  dayEnd?: number;
  windDown?: number;
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  let body: SummaryBody;
  try {
    body = (await request.json()) as SummaryBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.nowHour !== "number" || !Array.isArray(body.tasks)) {
    return NextResponse.json(
      { error: "Body must include nowHour, weather, tasks and agenda" },
      { status: 400 },
    );
  }

  if (!features.anthropic || body.nowHour >= (body.windDown ?? WIND_DOWN_HOUR)) {
    return NextResponse.json({
      note: deterministicDayNote(body.nowHour, body.tasks, body.agenda ?? [], { style: body.style, dayEnd: body.dayEnd, windDown: body.windDown }),
      source: "mock",
      model: null,
    });
  }

  try {
    const note = await getDaySummary({
      userName: body.userName ?? "there",
      nowHour: body.nowHour,
      weather: body.weather,
      tasks: body.tasks,
      agenda: body.agenda ?? [],
      style: body.style,
    });
    return NextResponse.json({ note, source: "live", model: config.anthropic.model });
  } catch (err) {
    return NextResponse.json(
      {
        note: deterministicDayNote(body.nowHour, body.tasks, body.agenda ?? [], { style: body.style, dayEnd: body.dayEnd, windDown: body.windDown }),
        source: "mock",
        error: (err as Error).message,
      },
      { status: 502 },
    );
  }
}
