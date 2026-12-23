import { shortDate, shortTime, type Homes } from "@/lib/clarify-batch";
import type { ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem, Project, Section } from "@/lib/types";

/**
 * How Clarify puts a suggestion into words: the short status on a list row, and the plain
 * sentence, details and button on the open item. Pure, so it is tested directly.
 */

export interface ViewContext {
  projects: Project[];
  todayIso: string;
  sections?: Section[];
  calendars?: { id: string; label: string }[];
  homes?: Homes;
}

const when = (s: { date: string | null; start: string | null }, todayIso: string) =>
  s.date ? `${shortDate(s.date, todayIso)}${s.start ? `, ${shortTime(s.start)}` : ""}` : "";

function projectName(s: ClarifySuggestion, ctx: ViewContext): string | undefined {
  const project = s.projectId ? ctx.projects.find((p) => p.id === s.projectId)?.name : undefined;
  const section = s.sectionId ? ctx.sections?.find((x) => x.id === s.sectionId)?.name : undefined;
  return project && section ? `${project} / ${section}` : project;
}

/** The kind of item, in words a reader knows: "Todoist Inbox", "Work email", "Notion note". */
export function sourceName(item: Pick<ClarifyItem, "kind" | "account">): string {
  if (item.kind === "task") return "Todoist Inbox";
  if (item.kind === "note") return "Notion note";
  return item.account === "work" ? "Work email" : item.account === "school" ? "School email" : "Email";
}

/** What happens to the item itself once its suggestion is accepted, so the click holds no surprise. */
export function sourceFate(item: Pick<ClarifyItem, "kind" | "account">, outcome: ClarifySuggestion["outcome"]): string {
  if (outcome === "trash") {
    if (item.kind === "task") return "Deletes the task in Todoist.";
    if (item.kind === "note") return "Moves the note to Notion's trash.";
    return "Archives the email: off your to-do label and out of the inbox, never deleted.";
  }
  if (outcome === "reply") return "You write the reply first; nothing is sent.";
  if (item.kind === "task") {
    if (outcome === "event" || outcome === "done") return "Completes the Inbox task.";
    if (outcome === "waiting") return "Moves the task to Waiting on.";
    if (outcome === "someday") return "Moves the task to Someday.";
    return "Edits the Inbox task in place.";
  }
  return item.kind === "note" ? "Marks the note Sorted in Notion." : "Takes the email off your to-do label.";
}

export interface SuggestionView {
  /** One plain sentence: "Make it a task", "Put it on the calendar". */
  headline: string;
  /** The new title, when the outcome has one. */
  title: string;
  /** Facts about it, one per line: "Home / Admin", "Sun, Dec 13, 3pm–4pm". */
  details: string[];
  /** The extra tasks and events it also makes, in words. */
  extras: string[];
  /** What happens to the original item. */
  fate: string;
}

/** The open item's suggestion, spelled out. */
export function describeSuggestion(item: Pick<ClarifyItem, "kind" | "account">, s: ClarifySuggestion, ctx: ViewContext): SuggestionView {
  const details: string[] = [];
  let headline: string;
  let title = "";
  switch (s.outcome) {
    case "task": {
      headline = item.kind === "task" ? "Turn it into a clear task" : "Make it a task";
      title = s.title;
      details.push(projectName(s, ctx) ?? "No project yet");
      const due = when(s, ctx.todayIso);
      if (due) details.push(`Do ${due}`);
      if (s.deadline) details.push(`Deadline ${shortDate(s.deadline, ctx.todayIso)}`);
      if (s.priority < 4) details.push(`Priority ${s.priority}`);
      if (s.duration) details.push(s.duration < 60 ? `Takes ${s.duration} min` : `Takes ${s.duration / 60} h`);
      if (s.taskLabels.length) details.push(s.taskLabels.map((l) => `@${l}`).join(" "));
      break;
    }
    case "event": {
      headline = "Put it on the calendar";
      title = s.title;
      if (s.date) details.push(`${shortDate(s.date, ctx.todayIso)}${s.start ? `, ${shortTime(s.start)}${s.end ? `–${shortTime(s.end)}` : ""}` : ""}`);
      else details.push("No date yet");
      const cal = s.calendarId ? ctx.calendars?.find((c) => c.id === s.calendarId)?.label : ctx.calendars?.[0]?.label;
      if (cal) details.push(`On ${cal}`);
      break;
    }
    case "reply":
      headline = "Reply to it";
      break;
    case "waiting":
      headline = s.waiting?.who ? `Waiting on ${s.waiting.who}` : "Waiting on someone";
      title = s.title;
      if (s.waiting?.followUp) details.push(`Check back ${shortDate(s.waiting.followUp, ctx.todayIso)}`);
      break;
    case "someday":
      headline = "Someday, maybe";
      break;
    case "file":
      if (s.notion) {
        headline = `Keep it in Notion as ${s.notion.type}`;
        if (s.notion.projectName) details.push(s.notion.projectName);
      } else headline = s.label ? `File it under ${s.label}` : "File it";
      break;
    case "done":
      headline = "It's already done";
      break;
    case "trash":
      headline = item.kind === "email" ? "Archive it" : "Let it go";
      break;
  }
  const extras = s.also.map((x) => {
    const at = x.outcome === "task" ? ctx.projects.find((p) => p.id === x.projectId)?.name : "";
    const date = when(x, ctx.todayIso);
    const meta = [at, date].filter(Boolean).join(", ");
    return `${x.outcome === "task" ? "Task" : "Event"}: ${x.title}${meta ? ` (${meta})` : ""}`;
  });
  return { headline, title, details, extras, fate: sourceFate(item, s.outcome) };
}

/** The Accept button's words for a suggestion. */
export function acceptLabel(item: Pick<ClarifyItem, "kind" | "account">, s: Pick<ClarifySuggestion, "outcome" | "notion">): string {
  switch (s.outcome) {
    case "task":
      return item.kind === "task" ? "Save task" : "Add task";
    case "event":
      return "Add to calendar";
    case "reply":
      return "Write the reply";
    case "waiting":
      return "Move to Waiting on";
    case "someday":
      return "Move to Someday";
    case "file":
      return s.notion ? "Keep in Notion" : "File it";
    case "done":
      return "Mark done";
    case "trash":
      return item.kind === "task" ? "Delete it…" : item.kind === "email" ? "Archive it" : "Trash it…";
  }
}

/**
 * Why the suggestion can't be accepted as it stands, or null when it can. Accept is then off and
 * the sentence says what's missing, so Change is the obvious next step.
 */
export function blocker(item: Pick<ClarifyItem, "kind">, s: ClarifySuggestion, homes: Homes, canReply: boolean): string | null {
  switch (s.outcome) {
    case "task":
      if (!s.title.trim()) return "It needs a title.";
      return s.projectId ? null : "Pick a project first.";
    case "event":
      if (!s.title.trim()) return "It needs a name.";
      if (!s.date || !s.start || !s.end) return "It needs a date and time.";
      return s.end > s.start ? null : "The end time is before the start.";
    case "reply":
      return canReply ? null : "Replies can only be drafted for personal email.";
    case "waiting":
      if (item.kind !== "task") return "Only Inbox tasks can wait on someone.";
      return homes.waitingId ? null : "There's no “Waiting on” project in Todoist.";
    case "someday":
      if (item.kind !== "task") return "Only Inbox tasks can move to Someday.";
      return homes.somedayId ? null : "There's no “Someday” project in Todoist.";
    case "file":
      if (item.kind === "note") return s.notion?.type ? null : "Pick a type first.";
      return s.label ? null : "Pick a label first.";
    default:
      return null;
  }
}

export type RowTone = "ready" | "ask" | "look" | "wait" | "none" | "";

/** A list row's status: a few plain words, and how it should read. */
export function rowStatus(opts: {
  suggesting: boolean;
  /** The suggestion; undefined while it hasn't come back, null when there isn't one. */
  suggestion: ClarifySuggestion | null | undefined;
  aiFailed: boolean;
  asking: boolean;
  ready: boolean;
  ctx: ViewContext;
  /** The item's kind: an email that's let go is archived, so its row says so. */
  kind?: ClarifyItem["kind"];
}): { text: string; tone: RowTone } {
  const { suggesting, suggestion: s, aiFailed, asking, ready, ctx, kind } = opts;
  if (!suggesting) return { text: "", tone: "" };
  if (asking) return { text: "Thinking about your answer…", tone: "wait" };
  if (s === undefined) return aiFailed ? { text: "No suggestion", tone: "none" } : { text: "Reading…", tone: "wait" };
  if (s === null) return { text: "No suggestion", tone: "none" };
  if (s.ask) return { text: "Needs your answer", tone: "ask" };
  const more = s.also.length ? ` + ${s.also.length} more` : "";
  return { text: `${rowSummary(s, ctx, kind)}${more}`, tone: ready ? "ready" : "look" };
}

/** The suggestion in a few words for a row: "Task in Home / Admin", "Event Sun, Dec 13, 3pm". */
export function rowSummary(s: ClarifySuggestion, ctx: ViewContext, kind?: ClarifyItem["kind"]): string {
  switch (s.outcome) {
    case "task": {
      const p = projectName(s, ctx);
      return p ? `Task in ${p}` : "Task, needs a project";
    }
    case "event": {
      const w = when(s, ctx.todayIso);
      return w ? `Event ${w}` : "Event, needs a time";
    }
    case "reply":
      return "Reply";
    case "waiting":
      return s.waiting?.who ? `Waiting on ${s.waiting.who}` : "Waiting on someone";
    case "someday":
      return "Someday";
    case "file":
      return s.notion ? `Notion: ${s.notion.type}` : s.label ? `File under ${s.label}` : "File";
    case "done":
      return "Already done";
    case "trash":
      return kind === "email" ? "Archive" : "Let it go";
  }
}

/** What was actually done with an item, in the fields a list row names. */
export interface Choice {
  outcome: ClarifySuggestion["outcome"];
  projectId?: string | null;
  sectionId?: string | null;
  label?: string | null;
  notion?: ClarifySuggestion["notion"];
  date?: string | null;
  start?: string | null;
  waitingWho?: string;
}

/**
 * The choice in the same few words as the suggestion's row ("Task in Home / Admin"), so the two
 * compare: the same words mean the suggestion was kept, different words are a correction to learn.
 */
export function choiceSummary(s: ClarifySuggestion, c: Choice, ctx: ViewContext, kind?: ClarifyItem["kind"]): string {
  const merged: ClarifySuggestion = {
    ...s,
    outcome: c.outcome,
    projectId: c.projectId ?? null,
    sectionId: c.sectionId ?? null,
    label: c.label ?? null,
    notion: c.notion ?? null,
    date: c.date ?? null,
    start: c.start ?? null,
    waiting: c.waitingWho ? { who: c.waitingWho, followUp: null } : null,
  };
  return rowSummary(merged, ctx, kind);
}

/** The item named for a correction: where it came from and what it was, kept short. */
export function feedbackItem(item: Pick<ClarifyItem, "kind" | "account" | "title" | "from">): string {
  const title = item.title.replace(/\s+/g, " ").trim().slice(0, 100);
  return `${sourceName(item)}${item.from ? ` from ${item.from.slice(0, 40)}` : ""}: ${title}`;
}

/**
 * The title the form shows for an outcome. Turning an event or a reply into a task takes the item's
 * task title (the work it asks for), not the event's name or "Reply to …".
 */
export function titleFor(outcome: ClarifySuggestion["outcome"], s: Pick<ClarifySuggestion, "outcome" | "title" | "taskTitle">): string {
  if (outcome === "task" && s.outcome !== "task") return s.taskTitle || s.title;
  return s.title;
}

/**
 * A fresh suggestion's fields over the form's, keeping every field the person already changed, so
 * answering the AI's question never wipes what they typed.
 */
export function keepEdited<T extends object>(current: T, suggested: Partial<T>, edited: ReadonlySet<string>): T {
  const out = { ...current };
  for (const k of Object.keys(suggested) as (keyof T)[]) {
    if (!edited.has(k as string) && suggested[k] !== undefined) out[k] = suggested[k] as T[keyof T];
  }
  return out;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const isoPlus = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** "today", "tomorrow", a weekday (the next one), "next week" (Monday) or a "YYYY-MM-DD"; else null. */
export function answerDate(answer: string, todayIso: string): string | null {
  const a = answer.trim().toLowerCase().replace(/[.!]$/, "").replace(/^(on|by|this|next) (?=\w+day$)/, "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(a)) return a;
  if (a === "today") return todayIso;
  if (a === "tomorrow") return isoPlus(todayIso, 1);
  const dow = new Date(`${todayIso}T12:00:00Z`).getUTCDay();
  if (a === "next week") return isoPlus(todayIso, ((8 - dow) % 7) || 7);
  const w = WEEKDAYS.indexOf(a);
  return w < 0 ? null : isoPlus(todayIso, ((w - dow + 7) % 7) || 7);
}

/**
 * An answer Clarify can apply itself, with no second model call: a tapped project (or "Project /
 * Section") for a task, or a plain date for a task or event. Anything else (a sentence, a name it
 * doesn't know) still goes to the model. The question is then answered, so it's dropped.
 */
export function localAnswer(answer: string, s: ClarifySuggestion, ctx: { projects: Project[]; sections: Section[]; todayIso: string }): ClarifySuggestion | null {
  const a = answer.trim().toLowerCase().replace(/^#\s*/, "").replace(/[.!]$/, "");
  if (!a) return null;
  if (s.outcome === "task") {
    const homes = ctx.projects.filter((p) => !p.inbox);
    const project = homes.find((p) => p.name.toLowerCase() === a);
    if (project) return { ...s, ask: null, projectId: project.id, sectionId: null, reason: `you said ${project.name}` };
    for (const sec of ctx.sections) {
      const p = homes.find((x) => x.id === sec.projectId);
      if (p && `${p.name} / ${sec.name}`.toLowerCase() === a) return { ...s, ask: null, projectId: p.id, sectionId: sec.id, reason: `you said ${p.name} / ${sec.name}` };
    }
  }
  if (s.outcome === "task" || s.outcome === "event") {
    const date = answerDate(a, ctx.todayIso);
    if (date) return { ...s, ask: null, date, reason: `you said ${answer.trim()}` };
  }
  return null;
}
