"use client";

import { hideReply, showReply, snoozeReply, unsnoozeReply } from "./reply-state";
import { isReplyShaped } from "./task-title";
import { offerUndo, write } from "./undo";

export interface LabelInfo {
  name: string;
  textColor?: string;
  backgroundColor?: string;
}

/** The connected account, once `loadLabels` has answered; until then, the browser's first account. */
let account = "";

/** Gmail's own link for a message — where "Reply" happens. */
export const gmailLink = (id: string) => `https://mail.google.com/mail/u/${account || "0"}/#inbox/${id}`;

/**
 * The AI's task for one personal email (`/api/replies/[id]/task`): a title naming the work the email
 * asks for, a priority and a due date. Read-only; adding the task still takes the person's click.
 */
export async function fillTaskFromEmail(id: string, todayIso: string): Promise<{ content?: string; priority: 1 | 2 | 4; due: string }> {
  const res = await fetch(`/api/replies/${id}/task`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ today: todayIso }),
  });
  const body = (await res.json().catch(() => ({}))) as { suggestion?: { content: string; priority: 1 | 2 | 3; dueDate: string | null }; error?: string };
  if (!res.ok || !body.suggestion) throw new Error(body.error || "Couldn't read a task from that.");
  // The email task reader answers on the dashboard's three levels; "someday" is plain P4.
  const p = body.suggestion.priority;
  // A "Reply to …" title keeps the subject the form already shows: the task should name the work.
  const content = isReplyShaped(body.suggestion.content) ? undefined : body.suggestion.content;
  return { ...(content ? { content } : {}), priority: p === 3 ? 4 : p, due: body.suggestion.dueDate ?? "" };
}

/** Hide the reply now; bring it back if Gmail refuses. Resolves true on success. */
async function optimistic(id: string, run: () => Promise<Response>): Promise<boolean> {
  hideReply(id);
  try {
    const res = await run();
    if (!res.ok) throw new Error();
    return true;
  } catch {
    showReply(id);
    return false;
  }
}

/** Archive: out of the inbox, kept in All Mail. Email is never trashed from the dashboard. */
export async function archiveReply(id: string, threadId?: string): Promise<boolean> {
  const body = (action: "archive" | "unarchive") =>
    JSON.stringify({ channel: "personal", action, sourceId: id, ...(threadId ? { threadId } : {}) });
  const ok = await optimistic(id, () =>
    fetch("/api/messages/action", { method: "POST", headers: { "content-type": "application/json" }, body: body("archive") }),
  );
  if (ok) {
    offerUndo("Email archived", async () => {
      const res = await fetch("/api/messages/action", { method: "POST", headers: { "content-type": "application/json" }, body: body("unarchive") });
      if (!res.ok) throw new Error();
      showReply(id);
    });
  }
  return ok;
}

export async function moveReply(id: string, label: string): Promise<boolean> {
  const ok = await optimistic(id, () =>
    fetch(`/api/replies/${id}/move`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label }),
    }),
  );
  if (ok) {
    offerUndo(`Email moved to ${label}`, async () => {
      await write(`/api/replies/${id}/restore`, "POST", { label });
      showReply(id);
    });
  }
  return ok;
}

/** "Wait a day": hidden in this browser only, so its undo touches nothing else. */
export function waitReply(id: string) {
  snoozeReply(id);
  offerUndo("Hidden for a day", async () => unsnoozeReply(id));
}

/** The page stays open all day, so a new label shows up within this long. */
const LABELS_FRESH_MS = 5 * 60_000;
let labelPromise: Promise<LabelInfo[]> | null = null;
let labelsAt = 0;

/** Gmail's labels, reused for a few minutes. A failed load isn't kept. */
export function loadLabels(): Promise<LabelInfo[]> {
  if (!labelPromise || Date.now() - labelsAt >= LABELS_FRESH_MS) {
    labelsAt = Date.now();
    labelPromise = fetch("/api/replies/meta")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((m: { labels: LabelInfo[]; account?: string }) => {
        account = m.account ?? "";
        return m.labels;
      })
      .catch(() => {
        labelPromise = null;
        return [];
      });
  }
  return labelPromise;
}

export type { TriageAction, TriageSuggestion } from "./types";
import type { TriageSuggestion } from "./types";

/** id → suggestion (null: asked, but the model had none). Kept for the page load, so reopening the queue costs nothing. */
const triageCache = new Map<string, TriageSuggestion | null>();

/** Suggestions the server already worked out in the background; the page passes them in on every render. */
export function seedTriage(stored: Record<string, TriageSuggestion | null>) {
  for (const [id, s] of Object.entries(stored)) if (!triageCache.has(id)) triageCache.set(id, s);
}

/** Every one of these already known: the queue can open filled in, with no loading line. */
export function cachedTriage(ids: string[]): Map<string, TriageSuggestion | null> | null {
  return ids.every((id) => triageCache.has(id)) ? new Map(ids.map((id) => [id, triageCache.get(id) ?? null])) : null;
}

/** AI suggestions for these emails; only ids not asked about yet go to the server. Read-only. */
const TRIAGE_BATCH = 8;

export async function loadTriage(ids: string[]): Promise<Map<string, TriageSuggestion | null>> {
  // One call reads at most this many; the oldest of a long queue simply go without.
  const missing = ids.filter((id) => !triageCache.has(id)).slice(0, TRIAGE_BATCH);
  if (missing.length) {
    const res = await fetch("/api/replies/triage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: missing }),
    });
    const body = (await res.json().catch(() => ({}))) as { suggestions?: TriageSuggestion[]; error?: string };
    if (!res.ok || !body.suggestions) throw new Error(body.error || "Couldn't get suggestions.");
    for (const id of missing) triageCache.set(id, body.suggestions.find((s) => s.id === id) ?? null);
  }
  return new Map(ids.map((id) => [id, triageCache.get(id) ?? null]));
}
