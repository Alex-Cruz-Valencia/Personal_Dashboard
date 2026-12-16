import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { quickAddTask, TODOIST_TAG } from "@/lib/tasks/todoist";
import { rejectCrossSite } from "@/lib/request-guard";
import { quickAddProblem, savedSummary } from "@/lib/quick-add";

/**
 * Quick Add (press Q). Body: { text } in Todoist's quick-add syntax, parsed by Todoist itself.
 * Answers with the new task's id and a line saying what Todoist saved, for the toast and its Undo.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) {
    return NextResponse.json({ error: "Set TODOIST_API_TOKEN to add tasks." }, { status: 400 });
  }

  let body: { text?: unknown };
  try {
    body = (await request.json()) as { text?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  const problem = quickAddProblem(body.text);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const task = await quickAddTask((body.text as string).trim());
    revalidateTag(TODOIST_TAG, { expire: 0 });
    const saved = savedSummary((task ?? {}) as Parameters<typeof savedSummary>[0]);
    return NextResponse.json({ ok: true, id: saved.id, text: saved.text }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
