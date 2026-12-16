"use client";

/**
 * Subtasks under a task, added through the normal task route, with one undo that deletes exactly
 * the ones just added. Shared by Task Assist's "Break it down" and "Write the first step".
 */

import { offerUndo, write } from "./undo";

/** Adds them in order (so they land as suggested); throws on the first refusal, after taking back the ones already added. */
export async function addSubtasks(parentId: string, contents: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const content of contents) {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, parentId }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; task?: { id?: unknown } };
    if (!res.ok) {
      await removeAll(ids).catch(() => undefined);
      throw new Error(body.error || "Couldn't add that. Try again.");
    }
    if (typeof body.task?.id === "string") ids.push(body.task.id);
  }
  const n = contents.length;
  offerUndo(n === 1 ? "Step added" : `${n} subtasks added`, () => removeAll(ids));
  return ids;
}

async function removeAll(ids: string[]) {
  for (const id of ids) await write(`/api/tasks/${encodeURIComponent(id)}`, "DELETE");
}
