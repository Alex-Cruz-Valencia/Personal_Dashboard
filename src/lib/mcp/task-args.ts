/**
 * Turns the MCP task tools' arguments into the same shapes `POST /api/tasks` and `PATCH /api/tasks/[id]`
 * take, checked by the same `newTaskProblem` / `taskPatchProblem`. Pure, so tests cover every refusal.
 * Priority is Todoist's own "P1"…"P4", as the task rows and Todoist show it.
 */

import { channelLabel, type Message } from "../messages";
import { newTaskProblem, taskPatchProblem } from "../tasks/validate";
import type { NewTask, TaskPatch } from "../tasks/todoist";
import { ToolInputError } from "./protocol";

const PRIORITIES = { P1: 1, P2: 2, P3: 3, P4: 4 } as const;
type PriorityName = keyof typeof PRIORITIES;

const NEW_KEYS = ["content", "description", "due", "dueDate", "priority", "projectId", "labels", "deadline", "durationMinutes", "fromMessage"];
const EDIT_KEYS = ["id", "content", "description", "due", "date", "priority", "projectId", "labels", "deadline", "durationMinutes"];

function unknownKeys(args: Record<string, unknown>, allowed: string[]) {
  const extra = Object.keys(args).filter((k) => !allowed.includes(k));
  if (extra.length) throw new ToolInputError(`Unknown argument${extra.length > 1 ? "s" : ""}: ${extra.join(", ")}`);
}

function priority(v: unknown): 1 | 2 | 3 | 4 | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string" && v.toUpperCase() in PRIORITIES) return PRIORITIES[v.toUpperCase() as PriorityName];
  throw new ToolInputError("priority must be P1, P2, P3 or P4");
}

/** A task id as Todoist issues them. */
export function taskId(v: unknown): string {
  if (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v)) return v;
  throw new ToolInputError("id must be a Todoist task id, as get_today or get_focus return it");
}

/**
 * Where a task came from, for its description: the channel, sender and subject, and the link back.
 * The model doesn't write this part, so a message can't put words in it beyond its own subject.
 */
export function sourceLine(m: Message): string {
  const subject = m.where.replace(/\s+/g, " ").slice(0, 200);
  return [`From ${channelLabel(m.channel)}: ${m.from.slice(0, 120)}, "${subject}"`, m.url].filter(Boolean).join("\n");
}

export function newTaskArgs(args: Record<string, unknown>, source?: Message): NewTask {
  unknownKeys(args, NEW_KEYS);
  const todoistPriority = priority(args.priority);
  const description = [typeof args.description === "string" ? args.description.trim() : "", source ? sourceLine(source) : ""]
    .filter(Boolean)
    .join("\n\n");
  const task: Record<string, unknown> = {
    content: args.content,
    ...(description ? { description } : {}),
    ...(args.due !== undefined ? { due: args.due } : {}),
    ...(args.dueDate !== undefined ? { dueDate: args.dueDate } : {}),
    ...(todoistPriority ? { todoistPriority } : {}),
    ...(args.projectId !== undefined ? { projectId: args.projectId } : {}),
    ...(args.labels !== undefined ? { labels: args.labels } : {}),
    ...(args.deadline !== undefined ? { deadline: args.deadline } : {}),
    ...(args.durationMinutes !== undefined ? { durationMinutes: args.durationMinutes } : {}),
  };
  if (args.description !== undefined && typeof args.description !== "string") throw new ToolInputError("description must be text");
  const problem = newTaskProblem(task);
  if (problem) throw new ToolInputError(problem);
  return { ...(task as unknown as NewTask), content: (task.content as string).trim() };
}

export function taskEditArgs(args: Record<string, unknown>): { id: string; edit: TaskPatch & { projectId?: string; date?: string | null } } {
  unknownKeys(args, EDIT_KEYS);
  const id = taskId(args.id);
  const todoistPriority = priority(args.priority);
  const edit: Record<string, unknown> = {};
  for (const k of ["content", "description", "due", "date", "projectId", "labels", "deadline", "durationMinutes"]) {
    if (args[k] !== undefined) edit[k] = args[k];
  }
  if (todoistPriority) edit.todoistPriority = todoistPriority;
  if (!Object.keys(edit).length) throw new ToolInputError("Nothing to change: give at least one field besides id.");
  if (edit.due !== undefined && edit.date !== undefined) throw new ToolInputError("Give due or date, not both.");
  const problem = taskPatchProblem(edit);
  if (problem) throw new ToolInputError(problem);
  return { id, edit: edit as TaskPatch & { projectId?: string; date?: string | null } };
}

/** The part of Todoist's answer worth handing back. */
export function taskSummary(raw: unknown): { id?: string; content?: string; due?: string; url?: string } {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as { id?: unknown; content?: unknown; due?: { string?: unknown; date?: unknown } | null; url?: unknown };
  return {
    ...(typeof r.id === "string" ? { id: r.id } : {}),
    ...(typeof r.content === "string" ? { content: r.content } : {}),
    ...(r.due && typeof (r.due.string ?? r.due.date) === "string" ? { due: String(r.due.string ?? r.due.date) } : {}),
    ...(typeof r.url === "string" ? { url: r.url } : {}),
  };
}
