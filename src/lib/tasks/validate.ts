/**
 * The limits every task write checks, in one place: `POST /api/tasks`, `PATCH /api/tasks/[id]`, and the
 * MCP's task tools. Each returns the first problem as a sentence safe to show, or null when it's fine,
 * so a bad value is a clear 400 (or tool error) rather than a vague Todoist one.
 */

/** Todoist task ids are short alphanumerics; anything else never reaches a URL. Same rule as `request-guard`. */
const validId = (id: unknown) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
const isIso = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const okLabels = (v: unknown) =>
  Array.isArray(v) && v.length <= 20 && v.every((l) => typeof l === "string" && l.length <= 60);
const okDuration = (v: unknown) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 1440;

/** A new task's body, as `POST /api/tasks` takes it. */
export function newTaskProblem(body: Record<string, unknown>): string | null {
  if (typeof body.content !== "string" || !body.content.trim()) return "content is required";
  if (body.content.length > 500) return "content is too long";
  if (body.priority !== undefined && ![1, 2, 3].includes(body.priority as number)) return "priority must be 1, 2 or 3";
  if (body.todoistPriority !== undefined && ![1, 2, 3, 4].includes(body.todoistPriority as number)) return "todoistPriority must be 1–4";
  if (body.dueDate !== undefined && !isIso(body.dueDate)) return "dueDate must be YYYY-MM-DD";
  if (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 16000)) return "description is too long";
  if (body.deadline !== undefined && !isIso(body.deadline)) return "deadline must be YYYY-MM-DD";
  if (body.durationMinutes !== undefined && !okDuration(body.durationMinutes)) return "durationMinutes must be 1–1440";
  if (body.due !== undefined && (typeof body.due !== "string" || body.due.length > 100)) return "due is too long";
  if (body.labels !== undefined && !okLabels(body.labels)) return "labels must be a short list of names";
  if (body.parentId !== undefined && !validId(body.parentId)) return "parentId must be a task id";
  if (body.sectionId !== undefined && !validId(body.sectionId)) return "sectionId must be an id";
  if (body.projectId !== undefined && typeof body.projectId !== "string") return "projectId must be a string";
  return null;
}

/** An edit, as `PATCH /api/tasks/[id]` takes it. */
export function taskPatchProblem(body: Record<string, unknown>): string | null {
  if (body.priority !== undefined && ![1, 2, 3].includes(body.priority as number)) return "priority must be 1 (urgent), 2 (normal) or 3 (someday)";
  return (
    (body.content !== undefined && !(typeof body.content === "string" && body.content.trim() && body.content.length <= 500) && "content must be non-empty text") ||
    (body.description !== undefined && !(typeof body.description === "string" && body.description.length <= 16000) && "description is too long") ||
    (body.due !== undefined && body.due !== null && !(typeof body.due === "string" && body.due.length <= 100) && "due is too long") ||
    (body.deadline !== undefined && body.deadline !== null && !isIso(body.deadline) && "deadline must be YYYY-MM-DD") ||
    (body.durationMinutes !== undefined && body.durationMinutes !== null && !okDuration(body.durationMinutes) && "durationMinutes must be 1–1440") ||
    (body.labels !== undefined && !okLabels(body.labels) && "labels must be a short list of names") ||
    (body.projectId !== undefined && typeof body.projectId !== "string" && "projectId must be a string") ||
    (body.sectionId !== undefined && !validId(body.sectionId) && "sectionId must be an id") ||
    (body.todoistPriority !== undefined && ![1, 2, 3, 4].includes(body.todoistPriority as number) && "todoistPriority must be 1–4") ||
    (body.date !== undefined && body.date !== null && !isIso(body.date) && "date must be YYYY-MM-DD") ||
    null
  );
}
