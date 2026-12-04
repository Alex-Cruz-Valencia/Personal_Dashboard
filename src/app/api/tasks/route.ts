import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { addTask, TODOIST_TAG, type NewTask } from "@/lib/tasks/todoist";
import { rejectCrossSite } from "@/lib/request-guard";
import { newTaskProblem } from "@/lib/tasks/validate";

/** Create a task. Body: { content, projectId?, sectionId?, parentId? (a subtask), priority? (1–3), due?, dueDate?, labels?, deadline?, durationMinutes?, description? }. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.todoist) {
    return NextResponse.json(
      { error: "Set TODOIST_API_TOKEN to add tasks." },
      { status: 400 },
    );
  }

  let body: NewTask;
  try {
    body = (await request.json()) as NewTask;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  const problem = newTaskProblem(body as unknown as Record<string, unknown>);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const task = await addTask({ ...body, content: body.content.trim() });
    revalidateTag(TODOIST_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
