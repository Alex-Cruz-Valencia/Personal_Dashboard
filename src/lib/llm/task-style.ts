/**
 * "How I make tasks": rules, examples and corrections that teach the AI to word and file tasks the
 * way the person does. Pure: shape checks and the prompt block. Storage is `task-profile.ts`.
 * The profile is built from their own Todoist (`npm run task:profile`), editable by hand, and never
 * in the repo; corrections come from Clarify, when they change a suggestion before saving it.
 */

export interface TaskStyleExample {
  /** What came in, roughly: a rough Inbox title or an email subject. Optional. */
  raw?: string;
  /** The task as the person would write it. */
  title: string;
  project?: string;
  section?: string;
  /** Todoist P1–P4 (1 = urgent). */
  priority?: 1 | 2 | 3 | 4;
}

export interface TaskProfile {
  /** Plain rules about wording and filing, in the person's terms. */
  rules: string[];
  /** How priority is chosen, in P1–P4 terms; only used where the prompt asks for P1–P4. */
  priority?: string;
  examples: TaskStyleExample[];
  updatedAt?: string;
}

/** What Clarify suggested for an item, and what the person saved instead. */
export interface TaskCorrection {
  raw: string;
  suggested: { title: string; project?: string; priority?: 1 | 2 | 3 | 4 };
  final: { title: string; project?: string; priority?: 1 | 2 | 3 | 4 };
  at: number;
}

export const MAX_RULES = 20;
export const MAX_EXAMPLES = 24;
/** Newest first; older ones drop off, so the prompt follows recent habits. */
export const MAX_CORRECTIONS = 30;
/** Corrections that go into one prompt. */
export const PROMPT_CORRECTIONS = 12;
/** The block's share of the model client's 12k input cap, so email bodies keep room; examples drop first, then older corrections. */
export const MAX_STYLE_CHARS = 2_800;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Angle brackets could open or close a tag in a prompt, so no stored text carries them. */
const safe = (v: unknown, max: number) => str(v, max).replace(/[<>]/g, "");
const prio = (v: unknown): 1 | 2 | 3 | 4 | undefined => (v === 1 || v === 2 || v === 3 || v === 4 ? v : undefined);

function example(v: unknown): TaskStyleExample | null {
  const e = (v ?? {}) as Record<string, unknown>;
  const title = safe(e.title, 140);
  if (!title) return null;
  const raw = safe(e.raw, 200);
  const project = safe(e.project, 60);
  const section = safe(e.section, 60);
  const priority = prio(e.priority);
  return { title, ...(raw ? { raw } : {}), ...(project ? { project } : {}), ...(section ? { section } : {}), ...(priority ? { priority } : {}) };
}

export function cleanTaskProfile(raw: unknown): TaskProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rules = (Array.isArray(r.rules) ? r.rules : []).map((x) => safe(x, 240)).filter(Boolean).slice(0, MAX_RULES);
  const examples = (Array.isArray(r.examples) ? r.examples : []).flatMap((x) => example(x) ?? []).slice(0, MAX_EXAMPLES);
  const priority = safe(r.priority, 400);
  if (!rules.length && !examples.length) return null;
  return { rules, examples, ...(priority ? { priority } : {}), ...(typeof r.updatedAt === "string" ? { updatedAt: r.updatedAt.slice(0, 40) } : {}) };
}

function side(v: unknown): TaskCorrection["final"] | null {
  const s = (v ?? {}) as Record<string, unknown>;
  const title = safe(s.title, 140);
  if (!title) return null;
  const project = safe(s.project, 60);
  const priority = prio(s.priority);
  return { title, ...(project ? { project } : {}), ...(priority ? { priority } : {}) };
}

/** A correction from the browser or the store → checked, or null. Only a real change is worth keeping. */
export function cleanCorrection(raw: unknown, now: number): TaskCorrection | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const suggested = side(r.suggested);
  const final = side(r.final);
  const rough = safe(r.raw, 200);
  if (!suggested || !final || !rough) return null;
  const same = suggested.title === final.title && suggested.project === final.project && suggested.priority === final.priority;
  if (same) return null;
  const at = typeof r.at === "number" && Number.isFinite(r.at) && r.at <= now ? r.at : now;
  return { raw: rough, suggested, final, at };
}

/** A new correction on top, the same rough item replaced, the list capped. */
export function addCorrectionTo(list: TaskCorrection[], c: TaskCorrection): TaskCorrection[] {
  return [c, ...list.filter((x) => x.raw !== c.raw)].slice(0, MAX_CORRECTIONS);
}

const pLabel = (p?: number) => (p ? `P${p}` : "");
const describe = (t: { title: string; project?: string; section?: string; priority?: number }) =>
  [JSON.stringify(t.title), t.project ? `in ${t.section ? `${t.project} / ${t.section}` : t.project}` : "", pLabel(t.priority)].filter(Boolean).join(" ");

/**
 * The block a prompt adds. `priority` only where the prompt speaks P1–P4. Corrections count most:
 * they are what the person did when the AI got it wrong.
 */
export function taskStyleBlock(profile: TaskProfile | null, corrections: TaskCorrection[], { priority = true } = {}): string {
  if (!profile && !corrections.length) return "";
  const out = ["How I write and file tasks (my own habits; follow them over the general rules above where they differ):"];
  for (const r of profile?.rules ?? []) out.push(`- ${r}`);
  if (priority && profile?.priority) out.push(`- Priority: ${profile.priority}`);
  const cs = corrections.slice(0, PROMPT_CORRECTIONS);
  if (cs.length) {
    out.push("Where an earlier suggestion was wrong and I fixed it (match the fix):");
    for (const c of cs) {
      const strip = (t: TaskCorrection["final"]) => (priority ? t : { ...t, priority: undefined });
      out.push(`- For ${JSON.stringify(c.raw)}: suggested ${describe(strip(c.suggested))}; I saved ${describe(strip(c.final))}`);
    }
  }
  const ex = profile?.examples ?? [];
  if (ex.length) {
    out.push("Tasks I wrote myself:");
    for (const e of ex) out.push(`- ${e.raw ? `${JSON.stringify(e.raw)} became ` : ""}${describe(priority ? e : { ...e, priority: undefined })}`);
  }
  while (out.length > 1 && out.join("\n").length > MAX_STYLE_CHARS) out.pop();
  if (/:$/.test(out[out.length - 1]) && out.length > 1) out.pop();
  return out.join("\n");
}
