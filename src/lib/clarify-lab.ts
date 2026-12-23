/**
 * The Clarify lab (`/lab/clarify`): prototype shapes for processing the same sample queue, so they can
 * be compared by hand. Nothing in the lab writes anywhere; finishing an item records what the real
 * Clarify *would* do (`wouldDo`). Pure, so the shapes share it and it's tested directly.
 */

import { titleFor } from "./clarify-view";
import { outcomesFor, type ClarifySuggestion } from "./llm/clarify-parse";
import type { ClarifyItem, Project, Section } from "./types";

export type LabOutcome = ClarifySuggestion["outcome"];

/** Everything an item can become, in one flat shape every prototype edits. */
export interface LabDraft {
  outcome: LabOutcome;
  title: string;
  projectId: string;
  sectionId: string;
  /** Task: "YYYY-MM-DD", "YYYY-MM-DD HH:MM", or typed words; "" for none. */
  due: string;
  deadline: string;
  priority: 1 | 2 | 3 | 4;
  labels: string[];
  duration: number | null;
  /** Event: date and times. */
  date: string;
  start: string;
  end: string;
  /** Waiting: who has to act. */
  who: string;
  /** File: a Gmail label, or a Notion type for a note. */
  label: string;
}

export interface LabEntry {
  item: ClarifyItem;
  /** The AI's suggestion (sample), or null when there isn't one. */
  s: ClarifySuggestion | null;
}

export interface LabContext {
  projects: Project[];
  sections: Section[];
  todayIso: string;
}

/** The outcomes this item can take, in the order the prototypes offer them. */
export const labOutcomes = (item: Pick<ClarifyItem, "kind" | "account">): readonly LabOutcome[] => {
  const base = outcomesFor(item);
  // Waiting and Someday are moves of an Inbox task: only offered for tasks.
  return base.filter((o) => (o === "waiting" || o === "someday" ? item.kind === "task" : true));
};

export const OUTCOME_NAME: Record<LabOutcome, string> = {
  task: "Task",
  event: "Event",
  reply: "Reply",
  waiting: "Waiting on",
  someday: "Someday",
  file: "File",
  done: "Done",
  trash: "Let go",
};

/** The name a prototype shows for an outcome on this item ("Archive" for email). */
export function outcomeName(o: LabOutcome, item: Pick<ClarifyItem, "kind">): string {
  if (o === "trash") return item.kind === "email" ? "Archive" : item.kind === "note" ? "Trash" : "Delete";
  if (o === "file" && item.kind === "note") return "Keep in Notion";
  return OUTCOME_NAME[o];
}

/** The draft a prototype opens with: the suggestion filled in, or the item as it is. */
export function draftFrom({ item, s }: LabEntry): LabDraft {
  const outcome = s?.outcome ?? "task";
  return {
    outcome,
    title: s ? titleFor(outcome, s) : item.title,
    projectId: s?.projectId ?? "",
    sectionId: s?.sectionId ?? "",
    due: s?.date ? (s.start && outcome !== "event" ? `${s.date} ${s.start}` : s.date) : (item.dueDate ?? ""),
    deadline: s?.deadline ?? item.deadline ?? "",
    priority: s && s.priority < 4 ? s.priority : (item.priority ?? 4),
    labels: s?.taskLabels ?? [],
    duration: s?.duration ?? item.durationMinutes ?? null,
    date: s?.date ?? "",
    start: s?.start ?? "",
    end: s?.end ?? "",
    who: s?.waiting?.who ?? "",
    label: s?.label ?? s?.notion?.type ?? "",
  };
}

/** Switch a draft to another outcome; the title follows unless `keepTitle` (the person edited it). */
export function switchOutcome(d: LabDraft, outcome: LabOutcome, s: ClarifySuggestion | null, keepTitle: boolean): LabDraft {
  return { ...d, outcome, title: keepTitle || !s ? d.title : titleFor(outcome, s) };
}

/** What's still missing before this draft can be done, or null when it's ready. */
export function labBlocker(d: LabDraft): string | null {
  switch (d.outcome) {
    case "task":
      if (!d.title.trim()) return "Needs a title";
      return d.projectId ? null : "Pick a project";
    case "event":
      if (!d.title.trim()) return "Needs a name";
      if (!d.date || !d.start || !d.end) return "Needs a date and time";
      return d.end > d.start ? null : "Ends before it starts";
    case "waiting":
      return d.title.trim() ? null : "Needs a title";
    case "file":
      return d.label ? null : "Pick a label";
    default:
      return null;
  }
}

/** One plain sentence: what the real Clarify would have done with this draft. */
export function wouldDo(item: Pick<ClarifyItem, "kind" | "account">, d: LabDraft, ctx: LabContext): string {
  const project = ctx.projects.find((p) => p.id === d.projectId)?.name;
  const section = ctx.sections.find((x) => x.id === d.sectionId)?.name;
  const where = project ? ` in ${section ? `${project} / ${section}` : project}` : "";
  const after = item.kind === "email" ? (item.account ? ", clear the email" : ", archive the email") : item.kind === "note" ? ", sort the note" : "";
  const due = d.due ? `, due ${d.due}` : "";
  switch (d.outcome) {
    case "task":
      return item.kind === "task" ? `Save “${d.title.trim()}”${where}${due}` : `Add task “${d.title.trim()}”${where}${due}${after}`;
    case "event":
      return `Add “${d.title.trim()}” to the calendar on ${d.date} ${d.start}–${d.end}${item.kind === "task" ? ", finish the task" : after}`;
    case "reply":
      return "Draft a reply in Gmail (never sent)";
    case "waiting":
      return `Move “${d.title.trim()}” to Waiting on${d.who ? ` (${d.who})` : ""}`;
    case "someday":
      return `Move “${d.title.trim()}” to Someday`;
    case "file":
      return item.kind === "note" ? `Keep the note in Notion as ${d.label}` : `File the email under ${d.label}`;
    case "done":
      return item.kind === "email" ? "Mark it done, clear the email" : item.kind === "note" ? "Mark the note done" : "Complete the task";
    case "trash":
      return item.kind === "email" ? "Archive the email" : item.kind === "note" ? "Move the note to Notion's trash" : "Delete the task (asks first)";
  }
}
