import type { Nudge, TriageAction, TriageSuggestion } from "@/lib/types";
import { screenAiLine } from "./summary-guard";

export const TRIAGE_ACTIONS: readonly TriageAction[] = ["archive", "task", "reply", "file", "leave"];
/** An action by name; "trash" (the old name, in stored profiles and model answers) is now archive. */
export const triageAction = (v: unknown): TriageAction | undefined => (v === "trash" ? "archive" : TRIAGE_ACTIONS.find((a) => a === v));

/**
 * Pure helpers for the background triage store, so they're tested without Redis.
 * Keys: `r:<messageId>` for an email in the reply queue, `w:<messageId>` for a Waiting on thread,
 * keyed by my last message so sending another follow-up gets a fresh look.
 */

/** An email is looked at again after this long, in case the model or my profile changed. */
export const KEEP_MS = 3 * 86_400_000;

/**
 * Who made a suggestion. Claude (through the MCP) is the main AI; the dashboard's own model
 * (`LLM_*`) fills gaps at once so nothing waits, and Claude replaces those on its next run.
 * Unset means the dashboard's own model.
 */
export type TriageSource = { by?: "claude" };

export type StoredTriage = TriageSource &
  (
    | { kind: "reply"; at: number; suggestion: TriageSuggestion | null }
    | { kind: "waiting"; at: number; nudge: Nudge }
    /** A Clarify item's entry from the model's answer, kept raw and checked again (`parseClarify`) each time it's read. */
    | { kind: "clarify"; at: number; raw: Record<string, unknown> }
  );

/** Made by Claude, so the dashboard's own model never writes over it and Claude needn't redo it. */
export const byClaude = (v: StoredTriage | undefined): boolean => v?.by === "claude";

export const replyKey = (messageId: string) => `r:${messageId}`;
export const waitingKey = (lastId: string) => `w:${lastId}`;
/** A Clarify item (task, email thread or note) by its queue id. */
export const clarifyKey = (itemId: string) => `c:${itemId}`;

/** Bigger than any real entry (titles, notes and up to two extras), so a junk value can't fill the store. */
export const MAX_CLARIFY_CHARS = 6_000;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A stored value back into shape, or null when it's malformed or too old. */
export function cleanStored(raw: unknown, now: number): StoredTriage | null {
  const v = cleanBody(raw, now);
  return v && (raw as Record<string, unknown>).by === "claude" ? { ...v, by: "claude" } : v;
}

function cleanBody(raw: unknown, now: number): StoredTriage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const at = typeof r.at === "number" ? r.at : NaN;
  if (!Number.isFinite(at) || now - at > KEEP_MS || at > now + 60_000) return null;
  if (r.kind === "reply") {
    if (r.suggestion === null) return { kind: "reply", at, suggestion: null };
    const s = (r.suggestion ?? {}) as Record<string, unknown>;
    const action = triageAction(s.action);
    const id = str(s.id, 64);
    if (!action || !id) return null;
    const label = str(s.label, 120);
    const summary = str(s.summary, 140);
    // Stored before summaries existed: look at it again so the row gets one. A summary held back
    // by the screen stays held, or every render would ask the model again.
    const held = !summary && s.summaryHeld === true;
    if (!summary && !held) return null;
    return {
      kind: "reply",
      at,
      suggestion: { id, action, reason: str(s.reason, 140), ...(summary ? { summary } : { summaryHeld: true }), ...(label ? { label } : {}) },
    };
  }
  if (r.kind === "clarify") {
    const raw = r.raw;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (JSON.stringify(raw).length > MAX_CLARIFY_CHARS) return null;
    return { kind: "clarify", at, raw: raw as Record<string, unknown> };
  }
  if (r.kind === "waiting") {
    const n = (r.nudge ?? {}) as Record<string, unknown>;
    if (n.action !== "nudge" && n.action !== "let_go") return null;
    const draft = str(n.draft, 1500);
    return {
      kind: "waiting",
      at,
      nudge: { action: n.action, reason: str(n.reason, 140), ...(n.action === "nudge" && draft ? { draft } : {}) },
    };
  }
  return null;
}

/**
 * The model's answer for one Waiting on thread → a checked suggestion, or null. The thread is
 * untrusted, so only a known action, a short plain reason and a plain-text draft are kept; a nudge
 * with no usable draft is still a nudge, just without the text.
 */
export function parseNudge(text: string, source = ""): Nudge | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const action = raw.action === "nudge" || raw.action === "let_go" ? raw.action : null;
  if (!action) return null;
  // `source` is my own sent message; the reason is screened against it like triage's (summary-guard).
  const reason = screenAiLine(typeof raw.reason === "string" ? raw.reason.replace(/\s+/g, " ").trim().slice(0, 140) : "", source);
  const draft =
    action === "nudge" && typeof raw.draft === "string"
      ? raw.draft.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1500)
      : "";
  return { action, reason, ...(draft ? { draft } : {}) };
}

/** What the background pass still has to look at: ids with nothing stored, oldest-first order kept. */
export function missingKeys(keys: string[], stored: Map<string, StoredTriage>): string[] {
  return [...new Set(keys)].filter((k) => !stored.has(k));
}
