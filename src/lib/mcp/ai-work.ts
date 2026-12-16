import "server-only";
import { loadClarifyQueue } from "@/lib/clarify-queue";
import { loadClarifyBasics, loadClarifyChoices, loadClarifyInput, type ClarifyRef } from "@/lib/clarify-inputs";
import { config, features, forceMock, isDemoMode } from "@/lib/config";
import { getDashboardData } from "@/lib/dashboard-data";
import { getMessageForDraft, listGmailLabels } from "@/lib/google/gmail";
import { messageTriageInputs } from "@/lib/llm/background-triage";
import { buildClarifyPrompt, clarifyEntries, parseClarify, type ClarifyInput } from "@/lib/llm/clarify-parse";
import { readEmailProfile } from "@/lib/llm/email-profile";
import { buildNudgePrompt } from "@/lib/llm/nudge";
import { buildTriagePrompt, parseTriage, type TriageEmail } from "@/lib/llm/triage";
import { byClaude, clarifyKey, parseNudge, replyKey, waitingKey, type StoredTriage } from "@/lib/llm/triage-keys";
import { readTriage, writeTriage } from "@/lib/llm/triage-store";
import { readTaskStyle } from "@/lib/llm/task-profile";
import { readCorrectionsBlock } from "@/lib/llm/ai-feedback-store";
import { resolveLocation } from "@/lib/location";
import { classifyError, type SourceIssue } from "@/lib/source-issues";
import { isoDateInZone } from "@/lib/time";
import { AI_JOBS, BATCH, batchProblem, DEFAULT_JOBS, MAX_ANSWER_CHARS, MAX_JOBS, pendingBatches, type AiJob } from "./ai-work-plan";
import { ToolInputError } from "./protocol";
import { THIRD_PARTY_NOTE } from "./views";

/**
 * Claude as the dashboard's AI, through the MCP. `aiWork` hands out what's still waiting for a
 * suggestion (Clarify items, reply-queue emails and messages, Waiting on threads) with the very
 * prompt the dashboard's own model would get; `saveAnswer` takes Claude's answer back through the
 * same parser (`parseClarify`, `parseTriage`, `parseNudge`) and keeps only what passes, in the
 * triage store the page already reads. Item text is always read here, never taken from the caller,
 * and a save may only name items that are waiting right now. Suggestions only: every write to
 * Todoist, Gmail, the calendar or Notion is still a click on the page.
 */

export interface AiWorkJob {
  job: AiJob;
  /** Pass back unchanged with the answer: the answer's `n` numbers count from 1 in this order. */
  ids: string[];
  instructions: string;
  input: string;
}

const me = () => config.userName ?? "me";

function guard(): void {
  if (forceMock || isDemoMode()) throw new ToolInputError("This dashboard shows sample data; there's nothing to suggest for.");
}

async function today(): Promise<{ timezone: string; todayIso: string }> {
  const { timezone } = await resolveLocation();
  return { timezone, todayIso: isoDateInZone(new Date(), timezone) };
}

/**
 * Keys Claude has already answered. One the dashboard's own model (`LLM_*`) filled is still
 * handed out, so Claude's answer replaces it: Claude is the main AI, the `LLM_*` model the stopgap.
 */
async function keptKeys(keys: string[]): Promise<Set<string>> {
  const stored = await readTriage(keys);
  return new Set([...stored].filter(([, v]) => byClaude(v)).map(([k]) => k));
}

/* ---------- Clarify ---------- */

async function clarifyQueue(timezone: string, todayIso: string): Promise<Map<string, ClarifyRef>> {
  const { items } = await loadClarifyQueue(timezone, todayIso);
  return new Map(items.map((i) => [i.id, { kind: i.kind, id: i.id, messageId: i.messageId, account: i.account }]));
}

async function clarifyContext(items: ClarifyInput[], issues: SourceIssue[]) {
  const note = (i: SourceIssue) => issues.push(i);
  const [basics, choices] = await Promise.all([loadClarifyBasics(note), loadClarifyChoices(note, items.some((i) => i.kind === "note"))]);
  return { ...basics, choices };
}

/** Every item read, in order, or why not: the answer's numbers count on this order, so a gap isn't allowed. */
async function readItems(refs: ClarifyRef[]): Promise<ClarifyInput[]> {
  const read = await Promise.allSettled(refs.map((r) => loadClarifyInput(r)));
  const failed = read.findIndex((r) => r.status === "rejected");
  if (failed >= 0) throw new ToolInputError(`Couldn't read ${refs[failed].kind} ${refs[failed].id} just now; call get_ai_work again.`);
  return read.map((r) => (r as PromiseFulfilledResult<ClarifyInput>).value);
}

/* ---------- Triage and nudges: what the page has waiting ---------- */

interface Mail {
  /** Personal reply-queue emails, by Gmail message id. */
  personal: Set<string>;
  /** What the page knows of each personal email (sender, subject, snippet): what a summary is checked against. */
  personalText: Map<string, TriageEmail>;
  /** Slack, work and school rows, by message key, with the text the row shows. */
  others: Map<string, TriageEmail>;
  /** Waiting on threads with my last message, by thread id. */
  waiting: Map<string, { to: string; subject: string; days: number; lastId: string }>;
}

async function mailWaiting(): Promise<Mail> {
  const data = await getDashboardData();
  return {
    personal: new Set(data.sources.email === "live" ? data.replies.flatMap((r) => (r.id ? [r.id] : [])) : []),
    personalText: new Map(
      data.sources.email === "live"
        ? data.replies.flatMap((r) => (r.id ? [[r.id, { id: r.id, from: r.from, subject: r.subject, body: r.snippet ?? "" }] as const] : []))
        : [],
    ),
    others: new Map(messageTriageInputs(data.messages).map((o) => [o.id, o])),
    waiting: new Map(data.sources.email === "live" ? data.waiting.filter((w) => w.lastId).map((w) => [w.id, w]) : []),
  };
}

const gmailLabels = () => (features.google ? listGmailLabels().then((ls) => ls.map((l) => l.name)) : Promise.resolve([]));

/* ---------- get_ai_work ---------- */

export async function aiWork(maxJobs = DEFAULT_JOBS): Promise<{ jobs: AiWorkJob[]; how: string; note: string; issues: SourceIssue[] }> {
  guard();
  const limit = Math.max(1, Math.min(MAX_JOBS, maxJobs));
  const jobs: AiWorkJob[] = [];
  const issues: SourceIssue[] = [];
  const { timezone, todayIso } = await today();
  // Read once per call: the same "how I write tasks" block for every Clarify job.
  const style = Promise.all([readTaskStyle(), readCorrectionsBlock("clarify")]).then((b) => b.filter(Boolean).join("\n\n"));
  const triageFeedback = readCorrectionsBlock("triage");

  // Clarify first: it's what the page opens on.
  const queue = await clarifyQueue(timezone, todayIso).catch((err: unknown) => {
    issues.push(classifyError("store", "Clarify queue", err));
    return new Map<string, ClarifyRef>();
  });
  const ids = [...queue.keys()];
  const kept = await keptKeys(ids.map(clarifyKey));
  for (const batch of pendingBatches(ids, new Set(ids.filter((id) => kept.has(clarifyKey(id)))), BATCH.clarify, limit)) {
    const read = await Promise.allSettled(batch.map((id) => loadClarifyInput(queue.get(id) as ClarifyRef)));
    const items = read.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (!items.length) continue;
    const ctx = await clarifyContext(items, issues);
    const { system, user } = buildClarifyPrompt({ items, ...ctx, todayIso, me: me(), style: await style });
    jobs.push({ job: "clarify", ids: items.map((i) => i.id), instructions: system, input: user });
  }

  if (jobs.length < limit && features.google) {
    const mail = await mailWaiting();
    const personal = [...mail.personal];
    const others = [...mail.others.keys()];
    const waiting = [...mail.waiting.keys()];
    const keptMail = await keptKeys([...personal, ...others].map(replyKey));
    const keptWaiting = await keptKeys([...mail.waiting.values()].map((w) => waitingKey(w.lastId)));
    const done = new Set([...personal, ...others].filter((id) => keptMail.has(replyKey(id))));
    const profile = await readEmailProfile().catch(() => null);

    if (personal.some((id) => !done.has(id))) {
      const labels = await gmailLabels();
      for (const batch of pendingBatches(personal, done, BATCH.triage, limit - jobs.length)) {
        const read = await Promise.allSettled(batch.map(async (id) => ({ id, ...(await getMessageForDraft(id)) })));
        const emails = read.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        if (!emails.length) continue;
        const { system, user } = buildTriagePrompt(emails, labels, profile, await triageFeedback);
        jobs.push({ job: "triage", ids: emails.map((e) => e.id), instructions: system, input: user });
      }
    }
    // Slack, work and school: the row's own text, and no Gmail labels (they're other accounts).
    for (const batch of pendingBatches(others, done, BATCH.triage, limit - jobs.length)) {
      const emails = batch.map((id) => mail.others.get(id) as TriageEmail);
      const { system, user } = buildTriagePrompt(emails, [], profile, await triageFeedback);
      jobs.push({ job: "triage", ids: batch, instructions: system, input: user });
    }
    const waitingDone = new Set(waiting.filter((id) => keptWaiting.has(waitingKey((mail.waiting.get(id) as { lastId: string }).lastId))));
    for (const [id] of pendingBatches(waiting, waitingDone, BATCH.nudge, limit - jobs.length)) {
      const w = mail.waiting.get(id) as { to: string; subject: string; days: number; lastId: string };
      const msg = await getMessageForDraft(w.lastId).catch(() => null);
      if (!msg?.body.trim()) continue;
      const { system, user } = buildNudgePrompt({ to: w.to, subject: w.subject, days: w.days, body: msg.body });
      jobs.push({ job: "nudge", ids: [id], instructions: system, input: user });
    }
  }

  return {
    jobs,
    how: "For each job, follow `instructions` as your rules and answer `input` with ONLY the JSON they ask for. Then call save_ai_suggestions with the job's `job`, its `ids` unchanged, and your JSON as `answer`. Nothing is changed in Todoist, Gmail, the calendar or Notion: the suggestions appear on the dashboard, and the person decides with a click.",
    note: THIRD_PARTY_NOTE,
    issues,
  };
}

/* ---------- save_ai_suggestions ---------- */

export async function saveAnswer(args: { job: unknown; ids: unknown; answer: unknown }): Promise<{ saved: number; withoutSuggestion: number }> {
  guard();
  const job = AI_JOBS.find((j) => j === args.job);
  if (!job) throw new ToolInputError(`job must be one of ${AI_JOBS.join(", ")}`);
  if (typeof args.answer !== "string" || !args.answer.trim()) throw new ToolInputError("answer must be the JSON text the instructions ask for");
  if (args.answer.length > MAX_ANSWER_CHARS) throw new ToolInputError("answer is too long");
  const answer = args.answer;
  const at = Date.now();

  if (job === "clarify") {
    const { timezone, todayIso } = await today();
    const queue = await clarifyQueue(timezone, todayIso);
    const problem = batchProblem(args.ids, new Set(queue.keys()), BATCH.clarify);
    if (problem) throw new ToolInputError(problem);
    const ids = args.ids as string[];
    const items = await readItems(ids.map((id) => queue.get(id) as ClarifyRef));
    const { projects, labels, choices } = await clarifyContext(items, []);
    const suggestions = parseClarify(answer, items, projects, labels, todayIso, choices);
    if (!suggestions.length) throw new ToolInputError("Nothing in that answer passed the checks: follow the reply format in `instructions`.");
    const entries = clarifyEntries(answer, items, suggestions);
    await writeTriage(new Map<string, StoredTriage>([...entries].map(([id, raw]) => [clarifyKey(id), { kind: "clarify", at, raw, by: "claude" }])));
    return { saved: entries.size, withoutSuggestion: ids.length - entries.size };
  }

  const mail = await mailWaiting();

  if (job === "triage") {
    const ids = args.ids as string[];
    // One batch is one kind: personal mail (Gmail labels apply) or other channels (they don't).
    const personal = Array.isArray(ids) && ids.every((id) => mail.personal.has(id));
    const current = personal ? mail.personal : new Set(mail.others.keys());
    const problem = batchProblem(args.ids, current, BATCH.triage);
    if (problem) throw new ToolInputError(problem);
    // The parser maps `n` to these ids, checks labels, and screens summaries against the text the
    // page has for each (summary-guard), so a contact detail Claude saw in the full email but the
    // row doesn't show is held back.
    const emails: TriageEmail[] = ids.map((id) => (personal ? mail.personalText.get(id) : mail.others.get(id)) ?? { id, from: "", subject: "", body: "" });
    const suggestions = parseTriage(answer, emails, personal ? await gmailLabels() : []);
    if (!suggestions.length) throw new ToolInputError("Nothing in that answer passed the checks: follow the reply format in `instructions`.");
    // Like the dashboard's own pass: an email looked at with nothing to suggest is kept as such.
    await writeTriage(new Map<string, StoredTriage>(ids.map((id) => [replyKey(id), { kind: "reply", at, suggestion: suggestions.find((s) => s.id === id) ?? null, by: "claude" }])));
    return { saved: suggestions.length, withoutSuggestion: ids.length - suggestions.length };
  }

  const problem = batchProblem(args.ids, new Set(mail.waiting.keys()), BATCH.nudge);
  if (problem) throw new ToolInputError(problem);
  const w = mail.waiting.get((args.ids as string[])[0]) as { lastId: string };
  const nudge = parseNudge(answer);
  if (!nudge) throw new ToolInputError('Expected {"action": "nudge" or "let_go", "reason": ..., "draft": ...}.');
  await writeTriage(new Map<string, StoredTriage>([[waitingKey(w.lastId), { kind: "waiting", at, nudge, by: "claude" }]]));
  return { saved: 1, withoutSuggestion: 0 };
}
