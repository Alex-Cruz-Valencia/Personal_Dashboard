import "server-only";
import { getAccountTodo } from "@/lib/composio/data";
import { getComposioMail } from "@/lib/composio/full";
import { newWords } from "@/lib/full-message";
import { config, features } from "@/lib/config";
import { clashWith } from "@/lib/clarify-batch";
import { takesTime } from "@/lib/event-status";
import { getAgenda, listWritableCalendars } from "@/lib/google/calendar";
import { getMessageForDraft, listGmailLabels } from "@/lib/google/gmail";
import type { ClarifyAnswer, ClarifyChoices, ClarifyInput, ClarifySuggestion, NoteChoices, WritableCalendar } from "@/lib/llm/clarify-parse";
import { getNote, getNoteChoices } from "@/lib/notion/data";
import { classifyError, type SourceIssue } from "@/lib/source-issues";
import { getTaskForAssist, listLabels, listProjects, listSections } from "@/lib/tasks/todoist";
import type { Project, Section } from "@/lib/types";

/**
 * What Clarify's suggestions are made from, read on the server: each item's text and the choices
 * (projects, labels, calendars, Notion) a suggestion may name. Shared by `/api/clarify/suggest`
 * and the MCP's suggestion tools, so both see the same items through the same checks.
 */

/** An item as the browser or the queue names it; its text is always read here, never taken from the caller. */
export interface ClarifyRef {
  kind: "task" | "email" | "note";
  id: string;
  messageId?: string;
  account?: "work" | "school";
}

export type Note = (issue: SourceIssue) => void;

export async function loadClarifyInput(a: ClarifyRef, answers: ClarifyAnswer[] = []): Promise<ClarifyInput> {
  if (a.kind === "task") {
    const t = await getTaskForAssist(a.id);
    return { id: a.id, kind: "task", title: t.content, body: t.description ?? "", answers };
  }
  if (a.kind === "note") {
    // Read from Notion here, and only a page in the in-tray database.
    if (!features.notion) throw new Error("Notion isn't connected");
    const { item, body } = await getNote(a.id);
    return { id: a.id, kind: "note", title: item.title, body, answers };
  }
  if (a.account === "work" || a.account === "school") {
    // Only a conversation still under the to-do label: an id from the browser can't reach other mail.
    const found = (await getAccountTodo(a.account)).find((t) => t.id === a.id);
    if (!found) throw new Error(`That ${a.account} email is no longer labeled`);
    // The newest message whole when Composio can send it; else Gmail's preview, as before.
    const full = found.messageId ? await accountBody(a.account, found.messageId, found.id).catch(() => "") : "";
    return { id: a.id, kind: "email", account: a.account, title: found.title, body: newWords(full || (found.detail ?? "")), from: found.from, answers };
  }
  if (!a.messageId) throw new Error("That email has no message to read");
  const m = await getMessageForDraft(a.messageId);
  return { id: a.id, kind: "email", title: m.subject, body: newWords(m.body), from: m.from, answers };
}

/** The newest message's text in a work or school conversation (the one the to-do label is on). */
export async function accountBody(account: "work" | "school", messageId: string, threadId: string): Promise<string> {
  const conv = await getComposioMail(account, messageId, threadId);
  const focus = conv.items.find((i) => i.id === messageId) ?? conv.items.at(-1);
  return focus?.body ?? "";
}

/** Projects and Gmail labels a suggestion may name. Without them it still suggests, but can't name one: said through `note`. */
export async function loadClarifyBasics(note: Note): Promise<{ projects: Project[]; labels: string[] }> {
  const [projects, labels] = await Promise.all([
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
  ]);
  return { projects, labels };
}

/** Sections, Todoist labels, calendars and (when a note is involved) Notion's types and projects. */
export async function loadClarifyChoices(note: Note, withNotes: boolean): Promise<ClarifyChoices> {
  const [sections, taskLabels, calendars, notion] = await Promise.all([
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
    features.notion && withNotes
      ? getNoteChoices().catch((err): NoteChoices | undefined => {
          note(classifyError("notion", "Notion types and projects for notes in Clarify", err));
          return undefined;
        })
      : undefined,
  ]);
  return { sections, taskLabels, calendars, notion };
}

/** Each suggested event, main or extra, gets what it would overlap, read from the calendar, so neither the card nor a batch adds one blind. */
export async function markClashes(suggestions: ClarifySuggestion[], timezone: string, note: Note): Promise<void> {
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
      r.value.filter((x) => !x.allDay && takesTime(x)).map((x) => ({ name: x.name.slice(0, 80), start: x.start, end: x.end })),
      e.start as string,
      e.end as string,
    );
  }
}
