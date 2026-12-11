/**
 * The AI's learning loop, pure so it's tested without a store. Every time a suggestion is acted
 * on, it's either kept as suggested or changed. A change becomes a correction ("suggested File
 * under Jobs, I made it a Task in Life Admin") that goes into the next prompts of the same kind
 * at once (`correctionsBlock`), and that the scheduled re-learn folds into the standing rules.
 * Keeps are only counted (`AiScore`), for the "right N of M" line. Nothing here holds message
 * bodies: an item is named by its source and subject, cut short.
 */

export type FeedbackSource = "clarify" | "triage";

export interface AiCorrection {
  source: FeedbackSource;
  /** What the item was, briefly: "Email from HireRight: Background check form". */
  item: string;
  /** The suggestion in a few words: "File under Jobs". */
  suggested: string;
  /** What was done instead: "Task in Life Admin / Professional". */
  chosen: string;
  at: number;
}

/** Kept and changed suggestions per local day ("2026-12-11"). */
export interface AiScore {
  days: Record<string, { kept: number; changed: number }>;
}

export const MAX_AI_CORRECTIONS = 60;
/** In one prompt: the newest of the matching source. */
export const PROMPT_AI_CORRECTIONS = 10;
export const MAX_FEEDBACK_CHARS = 1_400;
/** A correction teaches for this long; the scheduled re-learn keeps what lasts as a rule. */
export const KEEP_CORRECTION_MS = 60 * 86_400_000;
export const SCORE_DAYS = 30;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Plain, short, one line, no angle brackets (they'd read as tags in a prompt). */
const safe = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** A correction from the page, or null when it's malformed or nothing was changed. */
export function cleanAiCorrection(raw: unknown, now: number): AiCorrection | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const source = r.source === "clarify" || r.source === "triage" ? r.source : null;
  const item = safe(r.item, 160);
  const suggested = safe(r.suggested, 120);
  const chosen = safe(r.chosen, 120);
  const at = typeof r.at === "number" && Number.isFinite(r.at) && r.at <= now + 60_000 ? r.at : now;
  if (!source || !item || !suggested || !chosen) return null;
  if (suggested.toLowerCase() === chosen.toLowerCase()) return null;
  if (now - at > KEEP_CORRECTION_MS) return null;
  return { source, item, suggested, chosen, at };
}

/** Newest first; the same item corrected again replaces its older entry. */
export function addAiCorrection(list: AiCorrection[], c: AiCorrection): AiCorrection[] {
  return [c, ...list.filter((x) => !(x.source === c.source && x.item === c.item))].slice(0, MAX_AI_CORRECTIONS);
}

/** Drop one correction (the "forget this" button), by its time and item. */
export function removeAiCorrection(list: AiCorrection[], at: number, item: string): AiCorrection[] {
  return list.filter((x) => !(x.at === at && x.item === item));
}

/** The prompt block for one kind of suggestion, newest first, within its size cap; "" when none. */
export function correctionsBlock(list: AiCorrection[], source: FeedbackSource): string {
  const mine = list.filter((c) => c.source === source).slice(0, PROMPT_AI_CORRECTIONS);
  if (!mine.length) return "";
  const out = [
    "My recent corrections to your suggestions. Learn the pattern behind each one and apply it to similar items; they outrank the general rules:",
  ];
  for (const c of mine) {
    const line = `- ${c.item}: you suggested "${c.suggested}"; I chose "${c.chosen}".`;
    if ([...out, line].join("\n").length > MAX_FEEDBACK_CHARS) break;
    out.push(line);
  }
  return out.length > 1 ? out.join("\n") : "";
}

export function cleanScore(raw: unknown): AiScore {
  const days: AiScore["days"] = {};
  const src = raw && typeof raw === "object" ? ((raw as Record<string, unknown>).days ?? {}) : {};
  if (src && typeof src === "object") {
    for (const [day, v] of Object.entries(src as Record<string, unknown>)) {
      if (!ISO.test(day) || !v || typeof v !== "object") continue;
      const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
      const o = v as Record<string, unknown>;
      days[day] = { kept: n(o.kept), changed: n(o.changed) };
    }
  }
  return { days };
}

/** Count kept and changed suggestions on `day`, keeping the newest `SCORE_DAYS` days. */
export function bumpScore(score: AiScore, day: string, kept: number, changed: number): AiScore {
  if (!ISO.test(day)) return score;
  const cur = score.days[day] ?? { kept: 0, changed: 0 };
  const days = { ...score.days, [day]: { kept: cur.kept + Math.max(0, kept), changed: cur.changed + Math.max(0, changed) } };
  const keep = Object.keys(days).sort().slice(-SCORE_DAYS);
  return { days: Object.fromEntries(keep.map((d) => [d, days[d]])) };
}

/** The last seven days up to `today`: how many suggestions were kept out of all acted on. */
export function weekScore(score: AiScore, today: string): { kept: number; total: number } {
  if (!ISO.test(today)) return { kept: 0, total: 0 };
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 6);
  const start = from.toISOString().slice(0, 10);
  let kept = 0;
  let total = 0;
  for (const [day, v] of Object.entries(score.days)) {
    if (day < start || day > today) continue;
    kept += v.kept;
    total += v.kept + v.changed;
  }
  return { kept, total };
}
