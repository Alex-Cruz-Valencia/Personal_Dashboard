"use client";

/**
 * The page's side of the AI's learning loop (`/api/ai/feedback`). Fire and forget: acting on an
 * item never waits on it, and a failed report only loses one lesson. A correction also tells the
 * page (the `ai-learned` event), so it can say it was noted.
 */

export const AI_LEARNED_EVENT = "dashboard:ai-learned";

function post(body: unknown): Promise<boolean> {
  return fetch("/api/ai/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.ok)
    .catch(() => false);
}

/** Suggestions taken as they were. */
export function reportKept(count = 1): void {
  if (count > 0) void post({ kept: count });
}

/** A suggestion acted on differently: what it was, what was suggested, what was chosen. */
export function reportChange(c: { source: "clarify" | "triage"; item: string; suggested: string; chosen: string }): void {
  if (!c.suggested || !c.chosen || c.suggested.toLowerCase() === c.chosen.toLowerCase()) return void reportKept(1);
  void post(c).then((ok) => {
    if (ok) window.dispatchEvent(new CustomEvent(AI_LEARNED_EVENT, { detail: c }));
  });
}
