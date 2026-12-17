import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { resolveLocation } from "@/lib/location";
import { rejectCrossSite, validTaskId } from "@/lib/request-guard";
import { parseMoves } from "@/lib/tasks/batch-reschedule";
import { rescheduleTasks, TODOIST_TAG } from "@/lib/tasks/todoist";

/**
 * Move several tasks, each to its own day, in one Todoist Sync request (Reschedule all, the night
 * review's "move the rest", and their undo). Body: { moves: [{ id, date: "YYYY-MM-DD" or null }] }, 1–100 (null only for an undo).
 * Times and repeats are kept. Answers { moved: [{ id, from, to }], failed: [id] }: Todoist can take
 * some and refuse others, so a partly done batch is still a 200 and says which didn't move.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) {
    return NextResponse.json({ error: "Set TODOIST_API_TOKEN to edit tasks." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const moves = parseMoves(body);
  if (typeof moves === "string") return NextResponse.json({ error: moves }, { status: 400 });
  // parseMoves holds ids to the same rule; checked again here so no id reaches a URL unguarded.
  if (!moves.every((m) => validTaskId(m.id))) return NextResponse.json({ error: "Bad id." }, { status: 400 });

  try {
    const result = await rescheduleTasks(moves, (await resolveLocation()).timezone);
    if (result.moved.length) revalidateTag(TODOIST_TAG, { expire: 0 });
    if (!result.moved.length) return NextResponse.json({ error: "Todoist didn't move those tasks.", ...result }, { status: 502 });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
