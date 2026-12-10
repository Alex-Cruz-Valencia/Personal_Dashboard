/**
 * Pure rules for the MCP's suggestion tools (`ai-work.ts`): how pending items are batched, and
 * what a save may name. Kept apart so they're tested without the dashboard's loaders.
 */

export type AiJob = "clarify" | "triage" | "nudge";
export const AI_JOBS: readonly AiJob[] = ["clarify", "triage", "nudge"];

/** Items per job: the same batch sizes the dashboard's own model calls use. */
export const BATCH: Record<AiJob, number> = { clarify: 6, triage: 8, nudge: 1 };

export const DEFAULT_JOBS = 6;
export const MAX_JOBS = 12;
/** Longer than any real answer for a full batch; anything bigger is refused unread. */
export const MAX_ANSWER_CHARS = 40_000;

/** Ids with nothing kept yet, in queue order, cut into batches; at most `maxJobs` of them. */
export function pendingBatches(ids: readonly string[], kept: ReadonlySet<string>, size: number, maxJobs: number): string[][] {
  const todo = [...new Set(ids)].filter((id) => !kept.has(id));
  const out: string[][] = [];
  for (let i = 0; i < todo.length && out.length < maxJobs; i += size) out.push(todo.slice(i, i + size));
  return out;
}

/**
 * The ids a save names, checked against what's waiting right now: a list, not empty, no repeats,
 * at most one batch, and every one still in the queue. Returns the reason it's refused, or null.
 */
export function batchProblem(ids: unknown, current: ReadonlySet<string>, size: number): string | null {
  if (!Array.isArray(ids) || ids.length === 0) return "ids must be the non-empty list get_ai_work gave for this job";
  if (ids.length > size) return `at most ${size} ids per job`;
  if (!ids.every((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200)) return "ids must be strings";
  if (new Set(ids).size !== ids.length) return "ids repeat";
  const gone = ids.filter((id) => !current.has(id));
  if (gone.length) return `${gone.length === 1 ? "one item is" : `${gone.length} items are`} no longer waiting; call get_ai_work again`;
  return null;
}
