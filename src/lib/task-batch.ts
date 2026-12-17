/**
 * The browser's side of moving many tasks at once: `POST /api/tasks/reschedule`, 100 at a time
 * (Todoist's Sync limit), and the undo that sends the same tasks back to the days they were on.
 */

import { MAX_BATCH, undoMoves, type BatchResult, type Move, type Moved } from "./tasks/batch-reschedule";

/** Moves what it can; whatever the server refused or never answered for comes back in `failed`. */
export async function moveTasks(moves: Move[]): Promise<BatchResult> {
  const out: BatchResult = { moved: [], failed: [] };
  for (let i = 0; i < moves.length; i += MAX_BATCH) {
    const chunk = moves.slice(i, i + MAX_BATCH);
    try {
      const res = await fetch("/api/tasks/reschedule", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ moves: chunk }),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<BatchResult>;
      const moved = Array.isArray(body.moved) ? body.moved : [];
      const done = new Set(moved.map((m) => m.id));
      out.moved.push(...moved);
      out.failed.push(...chunk.filter((m) => !done.has(m.id)).map((m) => m.id));
    } catch {
      out.failed.push(...chunk.map((m) => m.id));
    }
  }
  return out;
}

/** Undo for a batch: one batch back. Throws when any task didn't go back, so the toast says so. */
export async function unmoveTasks(moved: Moved[]): Promise<void> {
  const back = undoMoves(moved);
  if (!back.length) return;
  const { failed } = await moveTasks(back);
  if (failed.length) throw new Error("Undo failed");
}
