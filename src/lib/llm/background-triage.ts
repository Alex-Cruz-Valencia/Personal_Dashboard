import "server-only";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { getMessageForDraft, listGmailLabels } from "@/lib/google/gmail";
import { channelLabel, type Message } from "@/lib/messages";
import type { Nudge, Reply, TriageSuggestion, Waiting } from "@/lib/types";
import { readEmailProfile } from "./email-profile";
import { readCorrectionsBlock } from "./ai-feedback-store";
import { suggestNudge } from "./nudge";
import { triageEmails, type TriageEmail } from "./triage";
import { missingKeys, replyKey, waitingKey, type StoredTriage } from "./triage-keys";
import { readTriage, writeFallback } from "./triage-store";
import { classifyError, logLine, type IssueService } from "@/lib/source-issues";

/**
 * Triage ahead of time. Each page render reads what's already done (fast, no model call) and, once
 * the response has gone out, looks at whatever is new: every email in the reply queue, and every
 * Waiting on thread. Results land in the store, so the next render (the page refreshes itself every
 * minute) has them. Proposals only: nothing here writes to Gmail.
 */

/** Same batch size the reply queue used, so each call stays under the client's input cap. */
const BATCH = 8;
/** Model calls in flight at once. */
const PARALLEL = 6;
/** In case something loops: model calls per hour from the background pass, per server instance. */
const MAX_CALLS_PER_HOUR = 60;
const HOUR = 3_600_000;

const calls: number[] = [];
let running: Promise<void> | null = null;

/** Model calls from here need the dashboard's own model. */
const enabled = () => features.llm && features.google && !isDemoMode() && !forceMock;
/** Reading what's kept doesn't: Claude can fill the store through the MCP with no model set up here. */
const readable = () => features.google && !isDemoMode() && !forceMock;

function takeCall(): boolean {
  const now = Date.now();
  while (calls.length && calls[0] < now - HOUR) calls.shift();
  if (calls.length >= MAX_CALLS_PER_HOUR) return false;
  calls.push(now);
  return true;
}

/** Background work has no page to show a failure on, so it's logged (never silently dropped). */
function logFailure(service: IssueService, what: string, err: unknown): void {
  console.error(logLine(classifyError(service, what, err)));
}

/** Run `jobs` with at most PARALLEL at a time; a failed job just leaves its emails for next time. */
async function pool(jobs: (() => Promise<void>)[]): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      await job().catch((err: unknown) => logFailure("ai", "Background email triage", err));
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
}

/**
 * Slack, work and school messages (Composio) as triage input, keyed by `Message.key`. Only the
 * preview the row already shows is sent, never a full message. Bulk mail is left out: it shows
 * in the list but gets no AI line, which keeps the whole inbox inside the hourly model budget.
 */
export function messageTriageInputs(messages: Message[]): TriageEmail[] {
  return messages
    .filter((m) => m.channel !== "personal" && !m.preview && !m.bulk)
    .map((m) => ({ id: m.key, from: m.from, subject: `${channelLabel(m.channel)}: ${m.where}`, body: m.text }));
}

/** What's already been worked out for this render's emails and messages. Never calls the model. */
export async function storedTriage(
  replies: Reply[],
  waiting: Waiting[],
  others: TriageEmail[] = [],
): Promise<{ triage: Record<string, TriageSuggestion | null>; nudges: Record<string, Nudge> }> {
  const empty = { triage: {}, nudges: {} };
  if (!readable()) return empty;
  const mail = [...replies.flatMap((r) => (r.id ? [r.id] : [])), ...others.map((o) => o.id)];
  const withLast = waiting.filter((w) => w.lastId);
  // A store that can't be read throws; the page reports it like any other failed read.
  const stored = await readTriage([...mail.map(replyKey), ...withLast.map((w) => waitingKey(w.lastId))]);
  const triage: Record<string, TriageSuggestion | null> = {};
  for (const id of mail) {
    const v = stored.get(replyKey(id));
    if (v?.kind === "reply") triage[id] = v.suggestion;
  }
  const nudges: Record<string, Nudge> = {};
  for (const w of withLast) {
    const v = stored.get(waitingKey(w.lastId));
    if (v?.kind === "waiting") nudges[w.id] = v.nudge;
  }
  return { triage, nudges };
}

/** Look at everything not yet triaged. One pass at a time per server; a second call waits for it. */
export function fillTriage(replies: Reply[], waiting: Waiting[], others: TriageEmail[] = []): Promise<void> {
  if (!enabled() || (!replies.length && !waiting.length && !others.length)) return Promise.resolve();
  if (!running) {
    running = fill(replies, waiting, others).finally(() => {
      running = null;
    });
  }
  return running;
}

async function fill(replies: Reply[], waiting: Waiting[], others: TriageEmail[]): Promise<void> {
  const mail = [...replies.flatMap((r) => (r.id ? [replyKey(r.id)] : [])), ...others.map((o) => replyKey(o.id))];
  const withLast = waiting.filter((w) => w.lastId);
  const stored = await readTriage([...mail, ...withLast.map((w) => waitingKey(w.lastId))]).catch((err: unknown) => {
    logFailure("store", "Background email triage (read)", err);
    return new Map<string, StoredTriage>();
  });
  const missing = new Set(missingKeys(mail, stored).map((k) => k.slice(2)));
  const otherTodo = others.filter((o) => missing.has(o.id));
  const replyIds = [...missing].filter((id) => !otherTodo.some((o) => o.id === id));
  const todo = withLast.filter((w) => !stored.has(waitingKey(w.lastId)));
  if (!replyIds.length && !todo.length && !otherTodo.length) return;

  const results = new Map<string, StoredTriage>();
  const jobs: (() => Promise<void>)[] = [];

  if (replyIds.length) {
    const context = Promise.all([listGmailLabels().then((ls) => ls.map((l) => l.name)), readEmailProfile()]);
    const feedback = readCorrectionsBlock("triage");
    for (let i = 0; i < replyIds.length; i += BATCH) {
      const ids = replyIds.slice(i, i + BATCH);
      jobs.push(async () => {
        if (!takeCall()) return;
        const [[labels, profile], settled] = await Promise.all([
          context,
          Promise.allSettled(ids.map(async (id) => ({ id, ...(await getMessageForDraft(id)) }))),
        ]);
        const emails = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        if (!emails.length) return;
        const suggestions = await triageEmails(emails, labels, profile, await feedback);
        const at = Date.now();
        // An email the model was shown but said nothing about is stored as "nothing to suggest".
        for (const e of emails) {
          results.set(replyKey(e.id), { kind: "reply", at, suggestion: suggestions.find((s) => s.id === e.id) ?? null });
        }
      });
    }
  }

  // Slack, work and school: the row's own text is the input, so no fetch. No Gmail labels apply
  // to them (they're other accounts), so "file" can't be suggested.
  for (let i = 0; i < otherTodo.length; i += BATCH) {
    const batch = otherTodo.slice(i, i + BATCH);
    jobs.push(async () => {
      if (!takeCall()) return;
      const profile = await readEmailProfile();
      const suggestions = await triageEmails(batch, [], profile, await readCorrectionsBlock("triage"));
      const at = Date.now();
      for (const e of batch) {
        results.set(replyKey(e.id), { kind: "reply", at, suggestion: suggestions.find((s) => s.id === e.id) ?? null });
      }
    });
  }

  for (const w of todo) {
    jobs.push(async () => {
      if (!takeCall()) return;
      const msg = await getMessageForDraft(w.lastId);
      if (!msg.body.trim()) return;
      const nudge = await suggestNudge({ to: w.to, subject: w.subject, days: w.days, body: msg.body });
      if (nudge) results.set(waitingKey(w.lastId), { kind: "waiting", at: Date.now(), nudge });
    });
  }

  await pool(jobs);
  await writeFallback(results).catch((err: unknown) => logFailure("store", "Background email triage (save)", err));
}

/** Results from the reply queue's own on-demand call, kept so they aren't asked for twice. */
export async function rememberTriage(ids: string[], suggestions: TriageSuggestion[]): Promise<void> {
  if (!enabled()) return;
  const at = Date.now();
  const entries = new Map<string, StoredTriage>(
    ids.map((id) => [replyKey(id), { kind: "reply", at, suggestion: suggestions.find((s) => s.id === id) ?? null }]),
  );
  await writeFallback(entries).catch((err: unknown) => logFailure("store", "Saved triage suggestions", err));
}
