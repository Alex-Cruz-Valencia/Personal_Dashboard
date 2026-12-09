import { NextResponse } from "next/server";
import { sampleSuggestion } from "@/lib/clarify-sample";
import { getAccountTodo } from "@/lib/composio/data";
import { config, features, forceMock, isDemoMode } from "@/lib/config";
import { clashWith } from "@/lib/clarify-batch";
import { getAgenda, listWritableCalendars } from "@/lib/google/calendar";
import { getMessageForDraft, listGmailLabels } from "@/lib/google/gmail";
import { clarifyItems, cleanAnswers, type ClarifyAnswer, type ClarifyInput } from "@/lib/llm/clarify";
import { guardAi, validMessageId } from "@/lib/llm/guard";
import { resolveLocation } from "@/lib/location";
import { getNote, getNoteChoices } from "@/lib/notion/data";
import { validNotionId } from "@/lib/notion/parse";
import { rejectCrossSite, validTaskId } from "@/lib/request-guard";
import { classifyError, logLine, type SourceIssue } from "@/lib/source-issues";
import { getTaskForAssist, listLabels, listProjects, listSections } from "@/lib/tasks/todoist";
import { isoDateInZone } from "@/lib/time";
import type { Project, Section } from "@/lib/types";
import type { ClarifySuggestion, NoteChoices, WritableCalendar } from "@/lib/llm/clarify";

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
    // The same sample afternoon meeting the day route shows, so the warning can be seen.
    const sampleSlots = [{ name: "Office hours", start: 15.5, end: 16.5 }];
    for (const s of suggestions) {
      if (s.outcome === "event" && s.start && s.end) s.clash = clashWith(sampleSlots, s.start, s.end);
      for (const x of s.also) if (x.outcome === "event" && x.start && x.end) x.clash = clashWith(sampleSlots, x.start, x.end);
    }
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

  // Sections, Todoist labels and calendars let the model fill in the whole form; without them it still suggests.
  const choices = Promise.all([
    features.todoist
      ? listSections().catch((err): Section[] => {
          note(classifyError("todoist", "Section suggestions in Clarify", err));
          return [];
        })
      : ([] as Section[]),
    features.todoist
      ? listLabels().catch((err): string[] => {
          note(classifyError("todoist", "Label suggestions for tasks in Clarify", err));
          return [];
        })
      : ([] as string[]),
    features.google
      ? listWritableCalendars().catch((err): WritableCalendar[] => {
          note(classifyError("google", "Calendar choices in Clarify", err));
          return [];
        })
      : ([] as WritableCalendar[]),
    // A note's Notion types and projects, only when a note is being asked about.
    features.notion && asked.some((a) => a.kind === "note")
      ? getNoteChoices().catch((err): NoteChoices | undefined => {
          note(classifyError("notion", "Notion types and projects for notes in Clarify", err));
          return undefined;
        })
      : undefined,
  ]).then(([sections, taskLabels, calendars, notion]) => ({ sections, taskLabels, calendars, notion }));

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
          if (a.kind === "note") {
            // Read from Notion here, and only a page in the in-tray database.
            if (!features.notion) throw new Error("Notion isn't connected");
            const { item, body } = await getNote(id);
            return { id, kind: "note", title: item.title, body, answers: given };
          }
          if (a.account === "work" || a.account === "school") {
            // Read again on the server, never taken from the browser: Gmail's preview of the newest message.
            const found = (await getAccountTodo(a.account)).find((t) => t.id === id);
            if (!found) throw new Error(`That ${a.account} email is no longer labeled`);
            return { id, kind: "email", account: a.account, title: found.title, body: found.detail ?? "", from: found.from, answers: given };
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
      (features.google ? listGmailLabels() : Promise.resolve([]))
        .then((ls) => ls.map((l) => l.name).filter((n) => n.toLowerCase() !== config.google.todoLabel.toLowerCase()))
        .catch((err): string[] => {
          note(classifyError("google", "Label suggestions in Clarify", err));
          return [];
        }),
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
    const suggestions = await clarifyItems({ items, projects, labels, todayIso, choices: await choices });
    await markClashes(suggestions, timezone, note);
    return NextResponse.json({ suggestions, issues });
  } catch (err) {
    // The message is generic by construction (see lib/llm/client.ts).
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}

/** Each suggested event, main or extra, gets what it would overlap, read from the calendar, so neither the card nor a batch adds one blind. */
async function markClashes(suggestions: ClarifySuggestion[], timezone: string, note: (i: SourceIssue) => void): Promise<void> {
  const events: { date: string | null; start: string | null; end: string | null; clash: string | null }[] = [
    ...suggestions.filter((s) => s.outcome === "event"),
    ...suggestions.flatMap((s) => s.also.filter((x) => x.outcome === "event")),
  ].filter((e) => e.date && e.start && e.end);
  const days = [...new Set(events.map((s) => s.date as string))];
  const read = await Promise.allSettled(days.map((d) => getAgenda(d, timezone)));
  const byDay = new Map(days.map((d, i) => [d, read[i]]));
  const failed = read.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) note(classifyError("google", "Conflict check in Clarify", failed.reason));
  for (const e of events) {
    const r = byDay.get(e.date as string);
    if (r?.status !== "fulfilled") continue;
    e.clash = clashWith(
      r.value.filter((x) => !x.allDay && !x.free).map((x) => ({ name: x.name.slice(0, 80), start: x.start, end: x.end })),
      e.start as string,
      e.end as string,
    );
  }
}
