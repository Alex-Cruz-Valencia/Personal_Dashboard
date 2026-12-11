import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { sampleSuggestion } from "@/lib/clarify-sample";
import { forceMock, isDemoMode } from "@/lib/config";
import { clashWith } from "@/lib/clarify-batch";
import { loadClarifyBasics, loadClarifyChoices, loadClarifyInput, markClashes } from "@/lib/clarify-inputs";
import { clarifyItems, cleanAnswers, parseStoredClarify, type ClarifyInput, type ClarifySuggestion } from "@/lib/llm/clarify";
import { guardAi, validMessageId } from "@/lib/llm/guard";
import { clarifyKey, type StoredTriage } from "@/lib/llm/triage-keys";
import { readTriage, writeFallback } from "@/lib/llm/triage-store";
import { resolveLocation } from "@/lib/location";
import { validNotionId } from "@/lib/notion/parse";
import { rejectCrossSite, validTaskId } from "@/lib/request-guard";
import { classifyError, logLine, type SourceIssue } from "@/lib/source-issues";
import { isoDateInZone } from "@/lib/time";

/** One model call covers this many items, so a long queue stays well under the hourly cap. */
const MAX_ITEMS = 6;

interface Asked {
  kind?: unknown;
  id?: unknown;
  messageId?: unknown;
  account?: unknown;
  answers?: unknown;
}

const validAsked = (a: Asked) =>
  typeof a.id === "string" &&
  (a.kind === "task" ? validTaskId(a.id) : a.kind === "note" ? validNotionId(a.id) : a.kind === "email" &&
      validMessageId(a.id) &&
      typeof a.messageId === "string" &&
      validMessageId(a.messageId) &&
      (a.account === undefined || a.account === "work" || a.account === "school"));

/**
 * Suggest what each item is and fill in its form. Read-only: every write is a later click.
 * Body: { items: [{ kind, id, messageId?, answers? }] }. `answers` are the person's replies to the
 * model's earlier questions on that item; a request carrying them asks about that one item only,
 * so an answer re-runs just the item it belongs to.
 */
export async function POST(request: Request) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const payload = (await request.json().catch(() => ({}))) as { items?: unknown };
  const asked = Array.isArray(payload.items) ? (payload.items as Asked[]) : [];
  const answers = asked.map((a) => cleanAnswers(a.answers));
  const answered = answers.some((a) => a && a.length > 0);
  const bad =
    asked.length === 0 || asked.length > MAX_ITEMS || !asked.every(validAsked) || answers.some((a) => a === null) || (answered && asked.length > 1);

  // Demo mode: canned answers, no model and no tokens, so the flow can still be tried.
  if (forceMock || isDemoMode()) {
    const blocked = rejectCrossSite(request);
    if (blocked) return blocked;
    if (bad) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const { timezone } = await resolveLocation();
    const todayIso = isoDateInZone(new Date(), timezone);
    const suggestions = asked.flatMap((a, i) => sampleSuggestion(a.id as string, answers[i] ?? [], todayIso) ?? []);
    // The same sample afternoon meeting the day route shows, so the warning can be seen.
    const sampleSlots = [{ name: "Office hours", start: 15.5, end: 16.5 }];
    for (const s of suggestions) {
      if (s.outcome === "event" && s.start && s.end) s.clash = clashWith(sampleSlots, s.start, s.end);
      for (const x of s.also) if (x.outcome === "event" && x.start && x.end) x.clash = clashWith(sampleSlots, x.start, x.end);
    }
    return NextResponse.json({ suggestions, issues: [] });
  }

  // As strict as the AI routes: same site, and a request with no Origin at all is refused.
  if (!request.headers.get("origin")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  if (bad) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const issues: SourceIssue[] = [];
  const note = (issue: SourceIssue) => {
    issues.push(issue);
    console.error(logLine(issue));
  };
  // Sections, Todoist labels and calendars let a suggestion fill in the whole form; without them it still suggests.
  const choices = loadClarifyChoices(note, asked.some((a) => a.kind === "note"));

  try {
    const [settled, { projects, labels }, { timezone }] = await Promise.all([
      Promise.allSettled(
        asked.map((a, i) =>
          loadClarifyInput(
            {
              kind: a.kind as ClarifyInput["kind"],
              id: a.id as string,
              messageId: a.messageId as string | undefined,
              account: a.account as "work" | "school" | undefined,
            },
            answers[i] ?? [],
          ),
        ),
      ),
      loadClarifyBasics(note),
      resolveLocation(),
    ]);
    const items = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const at = settled.findIndex((r) => r.status === "rejected");
    if (at >= 0) {
      const n = settled.filter((r) => r.status === "rejected").length;
      // Named after the first item that couldn't be read, so the fix points at the right service.
      const first = asked[at];
      const service = first.kind === "note" ? "notion" : first.account ? "composio" : first.kind === "email" ? "google" : "todoist";
      note(classifyError(service, `Suggestions for ${n === 1 ? "one item" : `${n} items`}`, (settled[at] as PromiseRejectedResult).reason));
    }
    const todayIso = isoDateInZone(new Date(), timezone);
    const ch = await choices;

    // Suggestions made ahead of time (by Claude through the MCP, or an earlier model call) serve an
    // item asked about for the first time, checked again against today's projects, labels and dates.
    // An answer to a question always goes to the model.
    const kept = answered
      ? new Map<string, StoredTriage>()
      : await readTriage(items.map((i) => clarifyKey(i.id))).catch((err: unknown) => {
          note(classifyError("store", "Saved Clarify suggestions", err));
          return new Map<string, StoredTriage>();
        });
    const suggestions: ClarifySuggestion[] = [];
    const rest: ClarifyInput[] = [];
    for (const item of items) {
      const v = kept.get(clarifyKey(item.id));
      const s = v?.kind === "clarify" ? parseStoredClarify(v.raw, item, projects, labels, todayIso, ch) : null;
      if (s) suggestions.push(s);
      else rest.push(item);
    }

    if (rest.length) {
      const what = `AI suggestions for ${rest.length === 1 ? "one item" : `${rest.length} items`}`;
      const blocked = guardAi(request, { spendsTokens: true });
      if (blocked) {
        if (!suggestions.length) return blocked;
        const body = (await blocked.clone().json().catch(() => ({}))) as { error?: string };
        note(classifyError("ai", what, new Error(body.error ?? "The AI isn't available.")));
      } else {
        try {
          const got = await clarifyItems({ items: rest, projects, labels, todayIso, choices: ch });
          suggestions.push(...got.suggestions);
          // Kept like Claude's, so the same item isn't paid for twice. Never after an answer: that's one person's conversation.
          if (!answered && got.entries.size) {
            const now = Date.now();
            const entries = new Map<string, StoredTriage>([...got.entries].map(([id, raw]) => [clarifyKey(id), { kind: "clarify", at: now, raw }]));
            await writeFallback(entries).catch((err: unknown) => note(classifyError("store", "Saving Clarify suggestions", err)));
          }
        } catch (err) {
          if (!suggestions.length) throw err;
          note(classifyError("ai", what, err));
        }
      }
    }
    await markClashes(suggestions, timezone, note);
    return NextResponse.json({ suggestions, issues });
  } catch (err) {
    // The message is generic by construction (see lib/llm/client.ts).
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
