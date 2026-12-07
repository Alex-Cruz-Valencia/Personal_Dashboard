import { NextResponse } from "next/server";
import { sampleSuggestion } from "@/lib/clarify-sample";
import { config, features, forceMock, isDemoMode } from "@/lib/config";
import { getMessageForDraft, listGmailLabels } from "@/lib/google/gmail";
import { clarifyItems, cleanAnswers, type ClarifyAnswer, type ClarifyInput } from "@/lib/llm/clarify";
import { guardAi, validMessageId } from "@/lib/llm/guard";
import { resolveLocation } from "@/lib/location";
import { rejectCrossSite, validTaskId } from "@/lib/request-guard";
import { classifyError, logLine, type SourceIssue } from "@/lib/source-issues";
import { getTaskForAssist, listProjects } from "@/lib/tasks/todoist";
import { isoDateInZone } from "@/lib/time";
import type { Project } from "@/lib/types";

/** One model call covers this many items, so a long queue stays well under the hourly cap. */
const MAX_ITEMS = 6;

interface Asked {
  kind?: unknown;
  id?: unknown;
  messageId?: unknown;
  answers?: unknown;
}

const validAsked = (a: Asked) =>
  typeof a.id === "string" &&
  (a.kind === "task" ? validTaskId(a.id) : a.kind === "email" && validMessageId(a.id) && typeof a.messageId === "string" && validMessageId(a.messageId));

/**
 * Suggest what each item is and fill in its form. Read-only: every write is a later click.
 * Body: { items: [{ kind, id, messageId?, answers? }] }. `answers` are the person's replies to the
 * model's earlier questions on that item; a request carrying them asks about that one item only,
 * so an answer re-runs just the item it belongs to.
 */
export async function POST(request: Request) {
  const payload = (await request.json().catch(() => ({}))) as { items?: unknown };
  const asked = Array.isArray(payload.items) ? (payload.items as Asked[]) : [];
  const answers = asked.map((a) => cleanAnswers(a.answers));
  const answered = answers.some((a) => a && a.length > 0);
  const bad =
    asked.length === 0 || asked.length > MAX_ITEMS || !asked.every(validAsked) || answers.some((a) => a === null) || (answered && asked.length > 1);

  // Demo mode: canned answers, no model and no tokens, so the flow can still be tried.
  if (forceMock || isDemoMode) {
    const blocked = rejectCrossSite(request);
    if (blocked) return blocked;
    if (bad) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    const { timezone } = await resolveLocation();
    const todayIso = isoDateInZone(new Date(), timezone);
    const suggestions = asked.flatMap((a, i) => sampleSuggestion(a.id as string, answers[i] ?? [], todayIso) ?? []);
    return NextResponse.json({ suggestions, issues: [] });
  }

  const blocked = guardAi(request, { spendsTokens: true });
  if (blocked) return blocked;
  if (bad) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const issues: SourceIssue[] = [];
  const note = (issue: SourceIssue) => {
    issues.push(issue);
    console.error(logLine(issue));
  };

  try {
    const [settled, projects, labels, { timezone }] = await Promise.all([
      Promise.allSettled(
        asked.map(async (a, i): Promise<ClarifyInput> => {
          const id = a.id as string;
          const given: ClarifyAnswer[] = answers[i] ?? [];
          if (a.kind === "task") {
            const t = await getTaskForAssist(id);
            return { id, kind: "task", title: t.content, body: t.description ?? "", answers: given };
          }
          const m = await getMessageForDraft(a.messageId as string);
          return { id, kind: "email", title: m.subject, body: m.body, from: m.from, answers: given };
        }),
      ),
      // Without these the model can still suggest, but can't name a project or label: say so.
      features.todoist
        ? listProjects().catch((err): Project[] => {
            note(classifyError("todoist", "Project suggestions in Clarify", err));
            return [];
          })
        : ([] as Project[]),
      // The to-do label itself is no place to file something out of it.
      listGmailLabels()
        .then((ls) => ls.map((l) => l.name).filter((n) => n.toLowerCase() !== config.google.todoLabel.toLowerCase()))
        .catch((err): string[] => {
          note(classifyError("google", "Label suggestions in Clarify", err));
          return [];
        }),
      resolveLocation(),
    ]);
    const items = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const unread = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (unread) {
      const n = settled.filter((r) => r.status === "rejected").length;
      note(classifyError(asked.some((a) => a.kind === "email") ? "google" : "todoist", `Suggestions for ${n === 1 ? "one item" : `${n} items`}`, unread.reason));
    }
    const suggestions = await clarifyItems({ items, projects, labels, todayIso: isoDateInZone(new Date(), timezone) });
    return NextResponse.json({ suggestions, issues });
  } catch (err) {
    // The message is generic by construction (see lib/llm/client.ts).
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
