import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { badId, rejectCrossSite, validTaskId } from "@/lib/request-guard";
import { resolveLocation } from "@/lib/location";
import { applyTaskEdit, deleteTask, TODOIST_TAG, type TaskPatch } from "@/lib/tasks/todoist";
import { taskPatchProblem } from "@/lib/tasks/validate";

function notConfigured() {
  return NextResponse.json(
    { error: "Set TODOIST_API_TOKEN to edit tasks." },
    { status: 400 },
  );
}

interface PatchBody extends TaskPatch {
  /** Move the task to this project. */
  projectId?: string;
  /** Move the task to this section (its project comes with it). */
  sectionId?: string;
  /**
   * Move the task to this day ("YYYY-MM-DD"), keeping its time and repeat, or null for no
   * date. The task menu's date shortcuts use this; `due` replaces the whole due instead.
   */
  date?: string | null;
}

/**
 * Edit a task. Accepts any of: content, description, priority (1–3),
 * due (natural language / null), labels, deadline (ISO date / null),
 * durationMinutes (number / null), projectId / sectionId (move),
 * todoistPriority (1–4), date (reschedule, ISO date / null).
 */
export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/tasks/[id]">,
) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) return notConfigured();
  const { id } = await ctx.params;
  if (!validTaskId(id)) return badId();

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  // Same limits as creating a task (POST /api/tasks) and the MCP's task tools.
  const problem = taskPatchProblem(body as unknown as Record<string, unknown>);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const task = await applyTaskEdit(id, body, (await resolveLocation()).timezone);
    revalidateTag(TODOIST_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, task });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}

/** Delete a task. */
export async function DELETE(
  request: Request,
  ctx: RouteContext<"/api/tasks/[id]">,
) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) return notConfigured();
  const { id } = await ctx.params;
  if (!validTaskId(id)) return badId();

  try {
    await deleteTask(id);
    revalidateTag(TODOIST_TAG, { expire: 0 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
