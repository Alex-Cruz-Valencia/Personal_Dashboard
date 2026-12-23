"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { batchReady, clashWith, findHomes, nextAfter, planTaskEdit, planWaiting, type BusySlot, type Homes } from "@/lib/clarify-batch";
import { acceptLabel, blocker, choiceSummary, describeSuggestion, feedbackItem, keepEdited, localAnswer, rowStatus, rowSummary, sourceFate, sourceName, titleFor, type Choice } from "@/lib/clarify-view";
import { titleFromSelection } from "@/lib/task-title";
import { reportChange, reportKept } from "@/lib/ai-feedback-client";
import { AiLearnedList, AiScorePill, useAiLearned } from "./AiLearned";
import { MAX_ROUNDS, type ClarifyAnswer, type ClarifyExtra, type ClarifySuggestion, type NoteChoices, type WritableCalendar } from "@/lib/llm/clarify-parse";
import { gmailLink, loadLabels, type LabelInfo } from "@/lib/reply-actions";
import type { SourceIssue } from "@/lib/source-issues";
import { loadTaskMeta } from "@/lib/task-meta";
import { addLater, isLater, LATER_KEY, readLater, sessionSummary, type LaterMap } from "@/lib/clarify-session";
import { importLegacy, putShared, useSharedValues } from "@/lib/shared-client";
import { offerUndo, write } from "@/lib/undo";
import type { ClarifyItem, Project, Section } from "@/lib/types";
import { DraftPanel } from "./ReplyQueue";
import { type TaskFields } from "./TaskMenu";
import { TaskComposer, type ComposerTask } from "./TaskComposer";
import { characterKeyAllowed } from "@/lib/shortcuts";

/**
 * Clarify: go through rough Inbox tasks, to-do emails and Notion in-tray notes one at a time and decide what each one
 * really is. It takes over the task card, so the calendar stays beside it. An item stays in the queue until it has a real home (a project, the calendar, a
 * label) or is finished. With AI on, the form arrives filled in; nothing is written until a click.
 * When the model can't tell, it asks one question with answers to tap; answering re-runs that item.
 */

type Filter = "all" | ClarifyItem["kind"];
type Outcome = ClarifySuggestion["outcome"];
type Suggestion = ClarifySuggestion;

/** Rows asked about per model call, so a full queue costs a few calls, not one each. */
const BATCH = 6;
const LINK = /\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s)<>]+)/g;
/** Punctuation right after a bare link belongs to the sentence, not the address. */
const bareUrl = (u: string) => u.replace(/[.,;:!?'"]+$/, "");
/** The most a new event's description can hold. */
const EVENT_NOTES_MAX = 8000;
const fitNotes = (s: string) => (s.length > EVENT_NOTES_MAX ? `${s.slice(0, EVENT_NOTES_MAX - 1)}…` : s);
/** Todoist titles and notes can be markdown links; this reads as their text. */
const plain = (s: string) => s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1");
const linksIn = (s: string) => [...s.matchAll(LINK)].map((m) => m[2] ?? bareUrl(m[3]));

/** Text with its links clickable. Everything else stays plain text. */
function Linked({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    parts.push(text.slice(at, m.index));
    const url = m[2] ?? bareUrl(m[3]);
    parts.push(
      <a key={m.index} href={url} target="_blank" rel="noreferrer">
        {m[1] ?? url}
      </a>,
    );
    at = m.index + (m[2] ? m[0].length : url.length);
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

function age(ms: number): string {
  if (!ms) return "";
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  return days < 1 ? "today" : days === 1 ? "1 day old" : `${days} days old`;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "That didn't go through. Try again.");
  return (await res.json().catch(() => ({}))) as { id?: string; inbox?: boolean; task?: { id?: string } };
}

interface Taken {
  text: string;
  undo: () => Promise<void>;
}

/** Everything `applySuggestion` needs beyond the item itself. */
interface ApplyContext {
  inboxId: string;
  homes: Homes;
  todayIso: string;
}

/** An outcome's color family (`.oc--*` in globals.css). Letting go of an email archives it, so it reads as archive. */
type Oc = Outcome | "archive";
const ocKey = (o: Outcome, kind: ClarifyItem["kind"]): Oc => (o === "trash" && kind === "email" ? "archive" : o);
const OC_NAME: Record<Oc, string> = {
  task: "Task",
  event: "Event",
  reply: "Reply",
  waiting: "Waiting",
  someday: "Someday",
  file: "File",
  done: "Done",
  trash: "Let go",
  archive: "Archive",
};

/** One-key shortcuts for the suggestion card's "Or" row. */
const QUICK_KEYS: Record<string, Outcome> = { t: "task", e: "event", r: "reply", f: "file", w: "waiting", s: "someday", d: "done", x: "trash" };
const keyFor = (o: Outcome) => `press ${Object.entries(QUICK_KEYS).find(([, v]) => v === o)?.[0].toUpperCase()}`;
/** What an "Or" choice does when clicked, for its tooltip. */
function quickHint(o: Outcome, isEmail: boolean): string {
  switch (o) {
    case "done":
      return "Mark it done now";
    case "trash":
      return isEmail ? "Archive it now: out of the inbox, never deleted" : "Let it go (asks first)";
    case "someday":
      return "Move it to Someday now";
    case "waiting":
      return "Move it to Waiting on";
    case "file":
      return isEmail ? "Pick a label to file it under" : "Keep it in Notion";
    default:
      return `Make it ${o === "event" ? "an event" : o === "reply" ? "a reply" : "a task"}, with the form filled in`;
  }
}

/** How a bulk-applied item reads in the end-of-session summary. */
const BATCH_RESULT: Record<ClarifySuggestion["outcome"], string> = {
  task: "Became a task",
  event: "Went on the calendar",
  reply: "Answered",
  waiting: "Waiting on someone",
  someday: "Moved to Someday",
  file: "Filed",
  done: "Already done",
  trash: "Archived or let go",
};

/** Where the email opens: its own account's link for work and school mail. */
const mailLink = (item: ClarifyItem) => item.url ?? gmailLink(item.id);
/** The thread route, told which inbox when it isn't the personal one. */
const threadUrl = (item: ClarifyItem) => `/api/clarify/thread/${item.id}`;
const threadBody = (item: ClarifyItem, body: Record<string, unknown>) => (item.account ? { ...body, account: item.account } : body);
/** The note route: sorts, files, trashes and restores one in-tray note. */
const noteUrl = (item: ClarifyItem) => `/api/clarify/note/${item.id}`;

/** Where an extra came from, in its notes, so it can be traced back. */
const sourceNote = (item: ClarifyItem) =>
  item.kind === "email"
    ? `From ${item.from}: ${item.title}\n${mailLink(item)}`
    : item.kind === "note"
      ? `From the Notion note: ${item.title}${item.url ? `\n${item.url}` : ""}`
      : `From the Inbox task: ${plain(item.title)}`;

/**
 * Finish the source once what it became exists elsewhere: complete the task, take the email off the
 * to-do label, or mark the note Sorted. Returns the undo, which puts it back as it was.
 */
async function finishItem(item: ClarifyItem): Promise<() => Promise<void>> {
  if (item.kind === "note") {
    await send(noteUrl(item), "POST", { action: "sort" });
    return () => write(noteUrl(item), "POST", { action: "restore", type: item.noteType ?? null, projectIds: item.noteProjects ?? [] });
  }
  if (item.kind === "email") {
    await send(threadUrl(item), "POST", threadBody(item, { action: "clear" }));
    return () => write(threadUrl(item), "POST", threadBody(item, { action: "restore" }));
  }
  await send(`/api/tasks/${item.id}/complete`, "POST");
  return () => write(`/api/tasks/${item.id}/reopen`, "POST");
}

/** Keep a note in Notion: Sorted, under a type and maybe a project. Undo puts it back in the in-tray. */
async function keepNote(item: ClarifyItem, type: string, projectId: string | null): Promise<() => Promise<void>> {
  await send(noteUrl(item), "POST", { action: "sort", type, projectId });
  return () => write(noteUrl(item), "POST", { action: "restore", type: item.noteType ?? null, projectIds: item.noteProjects ?? [] });
}

/**
 * Make the extra tasks and events an item also turns into. Returns the undo that removes them,
 * newest first. If one fails, the ones already made are removed again before the error goes up.
 */
async function makeExtras(extras: ClarifyExtra[], note: string): Promise<() => Promise<void>> {
  const made: (() => Promise<void>)[] = [];
  const undo = async () => {
    for (const u of [...made].reverse()) await u();
  };
  try {
    for (const x of extras) {
      if (x.outcome === "task") {
        const { task } = await send("/api/tasks", "POST", {
          content: x.title.trim(),
          ...(x.projectId ? { projectId: x.projectId } : {}),
          todoistPriority: x.priority,
          ...(x.date ? { due: x.start ? `${x.date} ${x.start}` : x.date } : {}),
          description: note,
        });
        if (task?.id) made.push(() => write(`/api/tasks/${task.id}`, "DELETE"));
      } else {
        const { id } = await send("/api/events", "POST", { name: x.title.trim(), date: x.date, startTime: x.start, endTime: x.end, description: fitNotes(note) });
        if (id) made.push(() => write(`/api/events/${encodeURIComponent(id)}`, "DELETE"));
      }
    }
  } catch (e) {
    await undo().catch(() => {});
    throw e;
  }
  return undo;
}

/** Run the main write after the extras; if it fails, the extras are taken back so nothing is half done. */
async function withExtras(extras: ClarifyExtra[], note: string, main: () => Promise<Taken>): Promise<Taken> {
  if (!extras.length) return main();
  const undoExtras = await makeExtras(extras, note);
  let taken: Taken;
  try {
    taken = await main();
  } catch (e) {
    await undoExtras().catch(() => {});
    throw e;
  }
  return {
    text: taken.text ? `${taken.text}, plus ${extras.length} more` : "",
    undo: async () => {
      await taken.undo();
      await undoExtras();
    },
  };
}

/**
 * Apply a suggestion as it stands, the same writes the form makes, for "Accept all ready".
 * Only suggestions `batchReady` accepts get here. Returns its undo: a real reverse write.
 */
async function applySuggestion(item: ClarifyItem, s: Suggestion, ctx: ApplyContext): Promise<Taken> {
  return withExtras(s.also, sourceNote(item), () => applyMain(item, s, ctx));
}

async function applyMain(item: ClarifyItem, s: Suggestion, { inboxId, homes, todayIso }: ApplyContext): Promise<Taken> {
  // An email or a note becomes a new task; an Inbox task is edited in place.
  const elsewhere = item.kind !== "task";
  const source = elsewhere ? sourceNote(item) : "";
  const finish = () => finishItem(item);
  // A link in the rough title would vanish with the rewrite, so it moves to the notes.
  const notes = item.detail ?? "";
  const lost = linksIn(item.title).filter((u) => !notes.includes(u) && !s.title.includes(u));
  const kept = lost.length ? [notes, ...lost].filter(Boolean).join("\n") : null;
  const due = s.date ? (s.start ? `${s.date} ${s.start}` : s.date) : "";

  switch (s.outcome) {
    case "task": {
      if (elsewhere) {
        const { task } = await send("/api/tasks", "POST", newTaskBody(s.title, s, source, due));
        const unfinish = await finish();
        return { text: "", undo: async () => { if (task?.id) await write(`/api/tasks/${task.id}`, "DELETE"); await unfinish(); } };
      }
      const plan = planTaskEdit(
        item,
        { title: s.title, projectId: s.projectId ?? "", sectionId: s.sectionId, priority: s.priority, due: due || undefined, deadline: s.deadline, labels: s.taskLabels, duration: s.duration, notes: kept },
        inboxId,
      );
      await send(`/api/tasks/${item.id}`, "PATCH", plan.patch);
      return { text: "", undo: () => write(`/api/tasks/${item.id}`, "PATCH", plan.undo) };
    }
    case "event": {
      const { id } = await send("/api/events", "POST", {
        name: s.title,
        date: s.date,
        startTime: s.start,
        endTime: s.end,
        description: elsewhere ? fitNotes(source) : fitNotes(kept ?? notes) || undefined,
        ...(s.calendarId ? { calendarId: s.calendarId } : {}),
      });
      const unfinish = await finish();
      return { text: "", undo: async () => { if (id) await write(`/api/events/${encodeURIComponent(id)}`, "DELETE"); await unfinish(); } };
    }
    case "waiting": {
      const plan = planWaiting(item, homes.waitingId ?? "", s.waiting, todayIso, inboxId, item.kind === "task" ? s.title : undefined);
      await send(`/api/tasks/${item.id}`, "PATCH", plan.patch);
      return { text: "", undo: () => write(`/api/tasks/${item.id}`, "PATCH", plan.undo) };
    }
    case "someday": {
      await send(`/api/tasks/${item.id}`, "PATCH", { projectId: homes.somedayId });
      return { text: "", undo: async () => { if (inboxId) await write(`/api/tasks/${item.id}`, "PATCH", { projectId: inboxId }); } };
    }
    case "file": {
      if (item.kind === "note" && s.notion) return { text: "", undo: await keepNote(item, s.notion.type, s.notion.projectId) };
      const { inbox } = await send(threadUrl(item), "POST", threadBody(item, { action: "file", label: s.label }));
      return { text: "", undo: () => write(threadUrl(item), "POST", threadBody(item, { action: "restore", label: s.label, inbox })) };
    }
    case "done":
      return { text: "", undo: await finish() };
    case "trash": {
      // Only an email gets here (`batchReady`), and it's archived, never deleted.
      if (item.kind !== "email") throw new Error("That suggestion needs opening first.");
      const { inbox } = await send(threadUrl(item), "POST", threadBody(item, { action: "archive" }));
      return { text: "", undo: () => write(threadUrl(item), "POST", threadBody(item, { action: "restore", inbox: inbox !== false })) };
    }
    default:
      throw new Error("That suggestion needs opening first.");
  }
}

/** A new task from an email, with every field the suggestion or form filled in. */
function newTaskBody(
  title: string,
  f: { projectId: string | null; sectionId: string | null; priority: number; deadline: string | null; taskLabels: string[]; duration: number | null },
  source: string,
  due: string,
) {
  return {
    content: title.trim(),
    ...(f.sectionId ? { sectionId: f.sectionId } : { projectId: f.projectId }),
    todoistPriority: f.priority,
    ...(due ? { due } : {}),
    ...(f.deadline ? { deadline: f.deadline } : {}),
    ...(f.taskLabels.length ? { labels: f.taskLabels } : {}),
    ...(f.duration ? { durationMinutes: f.duration } : {}),
    description: source,
  };
}

export function ClarifyPanel({ ai, onExit }: { ai: boolean; onExit: () => void }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  /** The open item has changes typed by hand; Esc then asks before leaving. */
  const dirty = useRef(false);
  const [escArmed, setEscArmed] = useState(false);
  const [items, setItems] = useState<ClarifyItem[] | null>(null);
  const [todayIso, setTodayIso] = useState("");
  const [issues, setIssues] = useState<SourceIssue[]>([]);
  const [sample, setSample] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  /** The row open on the right; any row, in any order. */
  const [selected, setSelected] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  /** "Accept all ready" asks once before it writes. */
  const [confirmAll, setConfirmAll] = useState(false);
  const [batchNote, setBatchNote] = useState<string | null>(null);
  const [cleared, setCleared] = useState(0);
  /** What each cleared item became this session, for the summary at the end. */
  const [results, setResults] = useState<string[]>([]);
  const learned = useAiLearned();
  const [showLearned, setShowLearned] = useState(false);
  // Skips are shared across devices (shared state, namespace "clarify"): item id → first day back.
  const later = useSharedValues("clarify") as LaterMap;
  const [suggestions, setSuggestions] = useState<ReadonlyMap<string, Suggestion | null>>(new Map());
  /** Why suggestions stopped, shown on the open item; null while they work. */
  const [aiError, setAiError] = useState<string | null>(null);
  const aiFailed = aiError !== null;
  const [fetching, setFetching] = useState(false);
  /** Answers given so far, per item; they go back with that item's next suggestion. */
  const [answers, setAnswers] = useState<ReadonlyMap<string, ClarifyAnswer[]>>(new Map());
  /** The item whose answer is being thought about, and a note when that failed. */
  const [asking, setAsking] = useState<string | null>(null);
  const [askNote, setAskNote] = useState<{ id: string; text: string } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [inboxId, setInboxId] = useState("");
  const [nowHour, setNowHour] = useState(9);
  const [labels, setLabels] = useState<LabelInfo[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [calendars, setCalendars] = useState<WritableCalendar[]>([]);
  /** What a Notion note can be kept as: the in-tray's types and open projects. */
  const [noteChoices, setNoteChoices] = useState<NoteChoices | null>(null);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    fetch("/api/clarify")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((b: { items: ClarifyItem[]; todayIso: string; nowHour: number; todoLabel: string; calendars?: WritableCalendar[]; notion?: NoteChoices | null; issues: SourceIssue[]; sample?: boolean }) => {
        if (!alive) return;
        setItems(b.items);
        setCalendars(b.calendars ?? []);
        setNoteChoices(b.notion ?? null);
        setTodayIso(b.todayIso);
        try {
          // Once: skips an older page kept in this browser move to shared state.
          const old = readLater(window.localStorage.getItem(LATER_KEY), b.todayIso);
          if (Object.keys(old).length) importLegacy("clarify", old);
          window.localStorage.removeItem(LATER_KEY);
        } catch {
          /* private mode: nothing was put off */
        }
        setNowHour(b.nowHour);
        setIssues(b.issues ?? []);
        setSample(Boolean(b.sample));
        // The to-do label itself is no place to file something out of it.
        loadLabels().then((l) => alive && setLabels(l.filter((x) => x.name.toLowerCase() !== b.todoLabel.toLowerCase())));
      })
      .catch(() => alive && setFailed(true));
    loadTaskMeta().then((m) => {
      if (!alive) return;
      setProjects(m.projects.filter((p) => !p.inbox));
      setInboxId(m.projects.find((p) => p.inbox)?.id ?? "");
      setSections(m.sections ?? []);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Bring the card fully into view, with the keys listening from the start.
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current?.closest(".card")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    root.current?.focus({ preventScroll: true });
  }, []);

  const waiting = (items ?? []).filter((i) => !isLater(later, i.id, todayIso));
  const shown = waiting.filter((i) => filter === "all" || i.kind === filter);
  const shownIds = shown.map((i) => i.id);
  const current = shown.find((i) => i.id === selected) ?? shown[0] ?? null;
  const homes = findHomes(projects);
  const ready = (i: ClarifyItem) => batchReady(i, suggestions.get(i.id), homes);
  const readyShown = shown.filter(ready);

  /** Open a row; on a narrow screen the form is below the list, so it scrolls there. */
  const open = (id: string | null, reveal = false) => {
    setSelected(id);
    if (reveal && window.matchMedia("(max-width: 900px)").matches) {
      requestAnimationFrame(() => detail.current?.scrollIntoView({ block: "start" }));
    }
  };

  /** The next row, wrapping to the top, so "Next" never runs out while anything is left. */
  const step = (by: 1 | -1) => {
    if (!current || shownIds.length < 2) return;
    const i = shownIds.indexOf(current.id);
    open(shownIds[(i + by + shownIds.length) % shownIds.length]);
  };

  // Demo mode has canned suggestions, so it reads like AI is on (no reply drafts, though).
  const suggesting = ai || sample;
  const addIssues = (more: SourceIssue[] | undefined) => {
    if (more?.length) setIssues((list) => [...list, ...more.filter((m) => !list.some((i) => i.what === m.what && i.reason === m.reason))]);
  };

  /** Drop the question and keep the best guess. */
  const dropAsk = useCallback((id: string) => {
    setSuggestions((m) => {
      const s = m.get(id);
      return s?.ask ? new Map(m).set(id, { ...s, ask: null }) : m;
    });
  }, []);

  /** Answer the model's question: that one item is suggested again with every answer so far. */
  const answer = useCallback(
    (item: ClarifyItem, text: string) => {
      const ask = suggestions.get(item.id)?.ask;
      const a = text.trim();
      if (!ask || !a || asking) return;
      const given = [...(answers.get(item.id) ?? []), { q: ask.question, a }];
      setAnswers((m) => new Map(m).set(item.id, given));
      // A tapped project or a plain date is applied here: no second trip to the model.
      const current = suggestions.get(item.id);
      const local = current ? localAnswer(a, current, { projects, sections, todayIso }) : null;
      if (local) {
        setAskNote(null);
        setSuggestions((m) => new Map(m).set(item.id, { ...current, ...local }));
        return;
      }
      setAsking(item.id);
      setAskNote(null);
      fetch("/api/clarify/suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ kind: item.kind, id: item.id, messageId: item.messageId, account: item.account, answers: given }] }),
      })
        .then(async (r) => {
          const b = (await r.json().catch(() => ({}))) as { suggestions?: Suggestion[]; issues?: SourceIssue[]; error?: string };
          if (!r.ok) throw new Error(b.error || "Couldn't ask the AI again.");
          addIssues(b.issues);
          const next = b.suggestions?.find((x) => x.id === item.id);
          if (next) setSuggestions((m) => new Map(m).set(item.id, next));
          else {
            dropAsk(item.id);
            setAskNote({ id: item.id, text: "The AI didn't come back with anything new, so this is its earlier guess." });
          }
        })
        .catch((e: Error) => {
          dropAsk(item.id);
          setAskNote({ id: item.id, text: `${e.message} The form keeps its earlier guess.` });
        })
        .finally(() => setAsking(null));
    },
    [suggestions, answers, asking, dropAsk, projects, sections, todayIso],
  );

  /** Put the item off until tomorrow, on every device; nothing changes in Todoist or Gmail. */
  const putOff = (item: ClarifyItem) => {
    open(nextAfter(shownIds, item.id));
    putShared("clarify", item.id, addLater({}, item.id, todayIso)[item.id]);
    offerUndo("Back tomorrow", async () => putShared("clarify", item.id, null));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The rest of the page is still in use, so only keys pressed in here count.
      const el = e.target as HTMLElement;
      // An item's own key (S for Someday in its "Or" row) already ran: it isn't also Skip.
      if (!root.current?.contains(el) || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      // In a field, Esc only leaves the field, so a half-typed title isn't lost to one key.
      if (el.matches("input:not([type=checkbox]), textarea, select")) {
        if (e.key === "Escape") root.current.focus({ preventScroll: true });
        return;
      }
      // In the task editor's chips and menus, keys belong to them.
      if (el.closest(".tcomp, [role=menu], [role=dialog]") && e.key !== "Escape") return;
      if (!characterKeyAllowed(e)) return; // Esc and the arrows still work with single keys off
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        // Changes on the open item would be lost: the first Esc says so, the second leaves.
        if (dirty.current && !escArmed) setEscArmed(true);
        else onExit();
      } else if (key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        step(1);
      } else if (key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        step(-1);
      } else if (key === "l" && current) putOff(current);
      else if (/^[1-4]$/.test(e.key) && current) {
        // 1–4 pick an answer to the question on screen, like tapping it.
        const choice = suggestions.get(current.id)?.ask?.choices[Number(e.key) - 1];
        if (choice) {
          e.preventDefault();
          answer(current, choice);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Each item opens at its top, and the keys carry on after a cleared row's buttons are gone.
  const currentId = current?.id;
  useEffect(() => {
    dirty.current = false;
    setEscArmed(false); // eslint-disable-line react-hooks/set-state-in-effect
    detail.current?.scrollTo(0, 0);
    // On a phone the page scrolls, not the detail: bring the new item's top into view.
    if (detail.current && detail.current.getBoundingClientRect().top < 0) detail.current.scrollIntoView({ block: "start" });
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [currentId]);

  // Suggestions for every row, a batch at a time, the open row first, so the list fills in.
  useEffect(() => {
    if (!suggesting || aiFailed || fetching || !items) return;
    const unasked = (i: ClarifyItem) => !asked.current.has(i.id);
    const order = current ? [current, ...shown.filter((i) => i.id !== current.id)] : shown;
    const batch = order.filter(unasked).slice(0, BATCH);
    if (!batch.length) return;
    batch.forEach((i) => asked.current.add(i.id));
    setFetching(true);
    fetch("/api/clarify/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: batch.map(({ kind, id, messageId, account }) => ({ kind, id, messageId, account })) }),
    })
      .then(async (r) => {
        const b = (await r.json().catch(() => ({}))) as { suggestions?: Suggestion[]; issues?: SourceIssue[]; error?: string };
        if (!r.ok || !b.suggestions) throw new Error(b.error || "The AI didn't answer.");
        return b as { suggestions: Suggestion[]; issues?: SourceIssue[] };
      })
      .then((b) => {
        addIssues(b.issues);
        setSuggestions((m) => {
          const next = new Map(m);
          for (const i of batch) next.set(i.id, b.suggestions.find((s) => s.id === i.id) ?? null);
          return next;
        });
      })
      .catch((e: Error) => {
        // Let the rows it took be asked again after Try again.
        batch.forEach((i) => asked.current.delete(i.id));
        setAiError(e.message || "The AI didn't answer.");
      })
      .finally(() => setFetching(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggesting, aiFailed, fetching, items, filter, currentId]);

  const forget = (ids: Set<string>) => {
    setItems((list) => list && list.filter((i) => !ids.has(i.id)));
  };

  const remove = (item: ClarifyItem, taken?: Taken | void) => {
    open(nextAfter(shownIds, item.id));
    forget(new Set([item.id]));
    setCleared((n) => n + 1);
    const result = taken?.text ?? "";
    setResults((r) => [...r, result]);
    // What it became shows up on the calendar and task list right away.
    router.refresh();
    if (!taken) return;
    offerUndo(taken.text, async () => {
      await taken.undo();
      setItems((list) => (list ? [item, ...list] : list));
      setCleared((n) => n - 1);
      setResults((r) => {
        const i = r.lastIndexOf(result);
        return i < 0 ? r : [...r.slice(0, i), ...r.slice(i + 1)];
      });
    });
  };

  /** Accept every ready suggestion in view as it stands. One undo takes the whole batch back. */
  const acceptAllReady = async () => {
    const batch = readyShown;
    setConfirmAll(false);
    if (!batch.length || applying) return;
    setApplying(true);
    setBatchNote(null);
    const ctx = { inboxId, homes, todayIso };
    const done: { item: ClarifyItem; taken: Taken }[] = [];
    const failedTitles: string[] = [];
    // One at a time, in list order: Todoist and Google rate-limit bursts.
    for (const item of batch) {
      const s = suggestions.get(item.id);
      if (!s) continue;
      try {
        done.push({ item, taken: await applySuggestion(item, s, ctx) });
      } catch {
        failedTitles.push(plain(s.title || item.title));
      }
    }
    setApplying(false);
    if (failedTitles.length) {
      setBatchNote(`${failedTitles.length === 1 ? "One" : failedTitles.length} didn't go through and stayed in the list: ${failedTitles.join(", ")}.`);
    }
    if (!done.length) return;
    const gone = new Set(done.map((d) => d.item.id));
    if (current && gone.has(current.id)) open(shownIds.find((id) => !gone.has(id)) ?? null);
    forget(gone);
    setCleared((n) => n + done.length);
    reportKept(done.length);
    setResults((r) => [...r, ...done.map((d) => BATCH_RESULT[suggestions.get(d.item.id)?.outcome ?? "task"])]);
    router.refresh();
    offerUndo(`${done.length} ${done.length === 1 ? "item" : "items"} clarified`, async () => {
      // Newest first, the reverse of how they were made.
      for (const d of [...done].reverse()) await d.taken.undo();
      setItems((list) => (list ? [...done.map((d) => d.item), ...list] : list));
      setCleared((n) => n - done.length);
      setResults((r) => r.slice(0, Math.max(0, r.length - done.length)));
    });
  };

  const total = waiting.length;
  const putOffCount = (items ?? []).length - waiting.length;
  const count = (k: Filter) => waiting.filter((i) => k === "all" || i.kind === k).length;
  const pct = total + cleared > 0 ? Math.round((cleared / (total + cleared)) * 100) : 0;
  const viewCtx = { projects, todayIso, sections, calendars, homes };
  const rowLine = (i: ClarifyItem) =>
    rowStatus({ suggesting, suggestion: suggestions.get(i.id), aiFailed, asking: asking === i.id, ready: ready(i), ctx: viewCtx, kind: i.kind });

  return (
    <div ref={root} className="clarify clarify--wide" tabIndex={-1} role="region" aria-label="Clarify" data-keyscope="clarify">
      <div className="card__head clarify__head">
        <h2 className="card__title">Clarify</h2>
        {items ? (
          <div className="card__count clarify__count">
            {total} left
            {cleared ? (
              <span key={cleared} className="clarify__done-n">
                {cleared} done
              </span>
            ) : null}
          </div>
        ) : null}
        {suggesting ? <AiScorePill state={learned.state} noted={learned.noted} open={showLearned} onToggle={() => setShowLearned((o) => !o)} /> : null}
        <button type="button" className="tasks__add clarify__back" onClick={onExit} title="Esc">
          Back to tasks
        </button>
      </div>
      <div className="clarify__progress" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="clarify__bar">
        <div className="clarify__tabs" role="tablist" aria-label="Show">
          {(["all", "task", "email", ...(count("note") || filter === "note" ? (["note"] as const) : [])] as Filter[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={`clarify__tab${filter === k ? " is-on" : ""}`} onClick={() => setFilter(k)}>
              {{ all: "All", task: "Todoist", email: "Email", note: "Notion" }[k]} <span>{count(k)}</span>
            </button>
          ))}
        </div>
        {suggesting && readyShown.length ? (
          confirmAll ? (
            <div className="clarify__batch" role="group" aria-label="Accept all ready">
              <span className="clarify__batch-q">
                Accept {readyShown.length} {readyShown.length === 1 ? "suggestion" : "suggestions"} as they are? One undo takes them all back.
              </span>
              <button type="button" className="rq__btn rq__btn--primary" disabled={applying} onClick={acceptAllReady}>
                Accept {readyShown.length}
              </button>
              <button type="button" className="rq__btn" disabled={applying} onClick={() => setConfirmAll(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="rq__btn clarify__all"
              disabled={applying}
              onClick={() => setConfirmAll(true)}
              title="Rows marked ✓ have a complete suggestion that needs nothing from you"
            >
              {applying ? "Accepting…" : `Accept all ready (${readyShown.length})`}
            </button>
          )
        ) : null}
      </div>

      {showLearned ? <AiLearnedList state={learned.state} onChanged={learned.reload} /> : null}
      <div className="clarify__notes">
        {failed ? <p className="clarify__note">Couldn&apos;t load what&apos;s waiting. Close this and try again.</p> : null}
        {sample ? <p className="clarify__note">Sample items. Nothing here is saved.</p> : null}
        {batchNote ? <p className="clarify__note clarify__issue" role="status">{batchNote}</p> : null}
        {issues.map((i) => (
          <p key={`${i.service}|${i.what}`} className="clarify__note clarify__issue" role="status">
            <strong>{i.what}</strong> didn&apos;t load: {i.reason}.{" "}
            {i.fix?.href ? (
              <a href={i.fix.href} target={i.fix.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
                {i.fix.text}
              </a>
            ) : (
              i.fix?.text
            )}
          </p>
        ))}
        {!items && !failed ? <p className="clarify__note">Gathering everything…</p> : null}
      </div>

      {items && !failed && shown.length === 0 ? (
        <div className={`clarify__end${results.length && !total ? " clarify__end--win" : ""}`}>
          {results.length && !total ? (
            <div className="clarify__burst" aria-hidden="true">
              {Array.from({ length: 14 }, (_, i) => (
                <i key={i} style={{ ["--i" as string]: i }} />
              ))}
            </div>
          ) : null}
          <p className="clarify__end-big">{results.length ? `${results.length} clarified. All clear.` : "All clear."}</p>
          {results.length && learned.state?.week.total ? (
            <p className="clarify__end-score">
              The AI got {learned.state.week.kept} of {learned.state.week.total} right this week
              {learned.state.corrections.length ? `, and learned ${learned.state.corrections.length} things from you` : ""}.
            </p>
          ) : null}
          {results.length ? (
            <ul className="clarify__summary" aria-label="This session">
              {sessionSummary(results).map((r) => (
                <li key={r.text}>
                  <span className="clarify__summary-n">{r.count}×</span> {r.text}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="clarify__note">
            {total ? "Nothing here in this view." : putOffCount ? `${putOffCount} put off until tomorrow.` : "Nothing here needs clarifying."}
          </p>
          <button type="button" className="rq__btn" onClick={onExit}>
            Back to tasks
          </button>
        </div>
      ) : null}

      {shown.length ? (
        <div className="clarify__split">
          <ul className="clarify__list" aria-label="Waiting to be clarified">
            {shown.map((i) => {
              const line = rowLine(i);
              const on = current?.id === i.id;
              const sug = suggestions.get(i.id);
              const oc = sug && !sug.ask && (line.tone === "ready" || line.tone === "look") ? ocKey(sug.outcome, i.kind) : null;
              return (
                <li key={i.id} className={`clarify__row${on ? " is-on" : ""}`}>
                  <button type="button" className="clarify__row-main" aria-current={on ? "true" : undefined} onClick={() => open(i.id, true)}>
                    <span className="clarify__row-top">
                      <span className="clarify__row-title">{plain(i.title)}</span>
                      <span className="clarify__row-age">{age(i.addedAt)}</span>
                    </span>
                    <span className="clarify__row-sub">
                      <span className="clarify__row-kind">{sourceName(i)}</span>
                      {line.text ? (
                        <span className={`clarify__row-ai${line.tone ? ` clarify__row-ai--${line.tone}` : ""}${oc ? ` oc oc--${oc}` : ""}`}>
                          {line.tone === "ready" ? <span className="clarify__row-ok" title="Ready to accept as it is">✓</span> : null}
                          {line.text}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div ref={detail} className="clarify__detail">
            {current ? (
              <ClarifyCard
                key={current.id}
                item={current}
                suggestion={suggestions.get(current.id) ?? null}
                thinking={suggesting && !aiFailed && !suggestions.has(current.id)}
                asking={asking === current.id}
                answered={answers.get(current.id)?.length ?? 0}
                askNote={askNote?.id === current.id ? askNote.text : null}
                aiError={suggesting && !suggestions.has(current.id) ? aiError : null}
                onRetryAi={() => setAiError(null)}
                onAnswer={(text) => answer(current, text)}
                onDropAsk={() => dropAsk(current.id)}
                projects={projects}
                sections={sections}
                labels={labels}
                calendars={calendars}
                noteChoices={noteChoices}
                todayIso={todayIso}
                nowHour={nowHour}
                inboxId={inboxId}
                ai={ai}
                onCleared={(taken) => remove(current, taken)}
                onNext={shown.length > 1 ? () => step(1) : undefined}
                onLater={todayIso ? () => putOff(current) : undefined}
                onDirty={() => {
                  dirty.current = true;
                  setEscArmed(false);
                }}
                escArmed={escArmed}
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function nextHour(nowHour: number): string {
  return `${String(Math.min(Math.floor(nowHour) + 1, 22)).padStart(2, "0")}:00`;
}
const plusHour = (t: string) => `${String(Math.min(Number(t.slice(0, 2)) + 1, 23)).padStart(2, "0")}:${t.slice(3)}`;

function ClarifyCard({
  item,
  suggestion: s,
  thinking,
  projects,
  sections,
  labels,
  calendars,
  noteChoices,
  todayIso,
  nowHour,
  inboxId,
  ai,
  onCleared,
  onNext,
  onLater,
  asking,
  answered,
  askNote,
  aiError,
  onRetryAi,
  onAnswer,
  onDropAsk,
  onDirty,
  escArmed,
}: {
  /** The person changed a field: Esc then asks before leaving. */
  onDirty?: () => void;
  /** Esc was pressed once with changes on this item. */
  escArmed?: boolean;
  item: ClarifyItem;
  suggestion: Suggestion | null;
  thinking: boolean;
  /** The answer to the model's question is being thought about. */
  asking: boolean;
  /** Questions already answered on this item. */
  answered: number;
  askNote: string | null;
  /** Why there's no suggestion: the AI call failed. Shown so it never fails quietly. */
  aiError: string | null;
  onRetryAi: () => void;
  onAnswer: (text: string) => void;
  onDropAsk: () => void;
  projects: Project[];
  sections: Section[];
  labels: LabelInfo[];
  /** Todoist labels a task can carry. */
  /** Calendars an event can go on; empty means the main one only. */
  calendars: WritableCalendar[];
  /** What a Notion note can be kept as; null when there are none, or they didn't load. */
  noteChoices: NoteChoices | null;
  todayIso: string;
  nowHour: number;
  inboxId: string;
  ai: boolean;
  onCleared: (taken?: Taken | void) => void;
  /** Open the next row; absent when this is the only one. */
  onNext?: () => void;
  /** Hide it until tomorrow, on every device. */
  onLater?: () => void;
}) {
  const isEmail = item.kind === "email";
  const isNote = item.kind === "note";
  /** An email or note becomes something new; an Inbox task is edited in place. */
  const elsewhere = item.kind !== "task";
  const [noteType, setNoteType] = useState(item.noteType ?? "");
  const [noteProject, setNoteProject] = useState(item.noteProjects?.[0] ?? "");
  const [outcome, setOutcome] = useState<Outcome>("task");
  /** The form is open: by choice ("Change"), or because there's no suggestion to accept. */
  const [editing, setEditing] = useState(false);
  /** The whole email or note, not just its first lines. */
  const [fullBody, setFullBody] = useState(false);
  const [title, setTitle] = useState(plain(item.title));
  const [fields, setFields] = useState<TaskFields>({ due: item.dueDate ?? "", priority: item.priority ?? 4, deadline: item.deadline ?? "", projectId: "", sectionId: "" });
  /** Labels to add (those already on the task stay). */
  const [addLabels, setAddLabels] = useState<string[]>([]);
  const [duration, setDuration] = useState<number | null>(item.durationMinutes ?? null);
  /** The task's description: its own notes for an Inbox task; for a new task, written above the source link. */
  const [desc, setDesc] = useState(item.kind === "task" ? (item.detail ?? "") : "");
  const [calendarId, setCalendarId] = useState("");
  /** What's booked on the event's date, for the clash warning; null while unknown. */
  const [slots, setSlots] = useState<BusySlot[] | null>(null);
  /** The "Waiting on" form: who, and when to check back. */
  const [waitWho, setWaitWho] = useState("");
  const [waitFollow, setWaitFollow] = useState("");
  /** The extra tasks and events this item also becomes; each can be unticked or renamed. */
  const [extras, setExtras] = useState<{ x: ClarifyExtra; on: boolean; mine?: boolean }[]>([]);
  const extrasMade = useRef<(() => Promise<void>) | null>(null);
  /** Once the extras exist they can't be changed here; the undo takes them back. */
  const [extrasLocked, setExtrasLocked] = useState(false);
  const [date, setDate] = useState(item.dueDate ?? "");
  const [start, setStart] = useState(() => nextHour(nowHour));
  const [end, setEnd] = useState(() => plusHour(nextHour(nowHour)));
  const [body, setBody] = useState<string | null>((isEmail && !item.account) || isNote ? null : (item.detail ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** The suggestion card's "Or → File" label picker is open. */
  const [quickFile, setQuickFile] = useState(false);
  const touched = useRef(false);
  /** Fields the person changed by hand ("content" is the title): a fresh suggestion never overwrites them. */
  const edited = useRef<Set<string>>(new Set());
  // A two-step finish (add the task, then clear the email) must not repeat its first step on a retry.
  const firstStepDone = useRef(false);
  const madeUndo = useRef<(() => Promise<void>) | null>(null);

  // The note or email text, read when the item opens. Work and school mail show Gmail's preview
  // until their newest message arrives through Composio.
  const bodyUrl = isNote
    ? noteUrl(item)
    : isEmail && item.messageId
      ? `/api/clarify/message/${item.messageId}${item.account ? `?account=${item.account}&thread=${encodeURIComponent(item.id)}` : ""}`
      : null;
  useEffect(() => {
    const url = bodyUrl;
    if (!url) return;
    let alive = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((b: { body: string }) => alive && setBody(b.body || item.detail || ""))
      .catch(() => alive && setBody(item.detail ?? ""));
    return () => {
      alive = false;
    };
  }, [bodyUrl, item.detail]);

  const canReply = isEmail && !item.account && ai;
  /** Put the suggestion into the form: when it arrives, and again on "Use the suggestion". */
  const fillFrom = (s: Suggestion) => {
    const keep = edited.current;
    const next = keep.has("outcome") ? outcome : s.outcome === "reply" && !canReply ? "task" : s.outcome;
    setOutcome(next);
    if (s.title && !keep.has("content")) setTitle(titleFor(next, s));
    // A task made from an email or note keeps the line that asked for it, above the link back.
    if (item.kind !== "task" && !keep.has("description")) setDesc(s.keyLine ? `“${s.keyLine}”` : "");
    if (s.date && !keep.has("date")) setDate(s.date);
    if (s.outcome === "event" && s.start && !keep.has("start")) {
      setStart(s.start);
      setEnd(s.end ?? plusHour(s.start));
    }
    setFields((f) =>
      keepEdited(
        f,
        {
          projectId: s.projectId ?? undefined,
          sectionId: s.sectionId ?? (s.projectId ? "" : undefined),
          due: s.date ? (s.start && s.outcome !== "event" ? `${s.date} ${s.start}` : s.date) : undefined,
          priority: s.priority < 4 ? s.priority : undefined,
          deadline: s.deadline ?? undefined,
        },
        keep,
      ),
    );
    if (s.taskLabels.length && !keep.has("labels")) setAddLabels(s.taskLabels.filter((l) => !(item.labels ?? []).includes(l)));
    if (s.duration && !keep.has("duration")) setDuration(s.duration);
    if (s.calendarId) setCalendarId(s.calendarId);
    if (s.waiting && !keep.has("waiting")) {
      setWaitWho(s.waiting.who);
      setWaitFollow(s.waiting.followUp ?? "");
    }
    setExtras((xs) => [...s.also.map((x) => ({ x, on: true })), ...xs.filter((e) => e.mine)]);
    if (s.notion) {
      setNoteType(s.notion.type);
      setNoteProject(s.notion.projectId ?? "");
    }
  };

  // The suggestion fills the form once, unless you've already started on it.
  useEffect(() => {
    if (s && !touched.current) fillFrom(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  // What the event would overlap, re-read whenever its date changes.
  useEffect(() => {
    if (outcome !== "event" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let alive = true;
    setSlots(null); // eslint-disable-line react-hooks/set-state-in-effect
    fetch(`/api/events/day?date=${date}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((b: { slots: BusySlot[] }) => alive && setSlots(b.slots))
      .catch(() => alive && setSlots(null));
    return () => {
      alive = false;
    };
  }, [outcome, date]);
  const clash = slots && start && end ? clashWith(slots, start, end) : null;

  /** Something changed by hand; `field` marks it as the person's, so a fresh suggestion leaves it alone. */
  const touch = (field?: string) => {
    touched.current = true;
    setError(null);
    if (field) {
      edited.current.add(field);
      onDirty?.();
    }
  };
  /** An outcome picked by hand takes its own title (a task gets the work, not "Reply to …"), unless the title was edited. */
  const pickOutcome = (o: Outcome) => {
    edited.current.add("outcome");
    setOutcome(o);
    if (s && !edited.current.has("content")) setTitle(titleFor(o, s));
  };

  /** Words selected in the email or note, offered as the title ("Use … as the title"). */
  const [picked, setPicked] = useState("");
  const grabSelection = () => {
    const sel = window.getSelection();
    const inBody = sel && sel.anchorNode && (sel.anchorNode.parentElement?.closest(".clarify__body") ?? null);
    setPicked(inBody ? titleFromSelection(sel.toString()) : "");
  };
  const usePicked = () => {
    // A reply, file, done or trash has no title of its own: the words make it a task.
    if (outcome !== "task" && outcome !== "event" && outcome !== "waiting" && outcome !== "someday") {
      edited.current.add("outcome");
      setOutcome("task");
    }
    touch("content");
    setTitle(picked);
    setPicked("");
    window.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => focusTitle(false));
  };

  /** The picked words as a second task, made alongside the item when it's finished (with the same undo). */
  const addPicked = () => {
    touch("extras");
    setExtras((xs) => [
      ...xs,
      { x: { outcome: "task", title: picked, projectId: fields.projectId || null, date: null, start: null, end: null, priority: 4, clash: null }, on: true, mine: true },
    ]);
    setPicked("");
    window.getSelection()?.removeAllRanges();
  };

  // The question's buttons vanish once answered; focus lands on the decision, not the page, so keys keep working.
  const decide = useRef<HTMLElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) decide.current?.focus({ preventScroll: true });
  }, [asking, s]);

  // An answer asks for a fresh suggestion; it fills every field the person hasn't changed (`edited`).
  const answerWith = (text: string) => {
    touched.current = false;
    onAnswer(text);
  };

  /**
   * The learning loop: once an item is done, was the suggestion kept as it was, or changed? A change
   * is a correction the next suggestions follow (`/api/ai/feedback`). Task wording, project and
   * priority are also taught separately (`learn`).
   */
  const judge = (choice: Choice | undefined) => {
    if (!s || !choice) return;
    const ctx = { projects, todayIso, sections, calendars, homes: { waitingId: home("waiting on"), somedayId: home("someday") } };
    // A changed title is a correction too, so the next suggestions learn the wording.
    const was = titleFor(choice.outcome, s).trim();
    const retitled = edited.current.has("content") && title.trim() !== was;
    const suggested = rowSummary(s, ctx, item.kind) + (retitled ? ` · “${was}”` : "");
    const chosen = choiceSummary(s, choice, ctx, item.kind) + (retitled ? ` · “${title.trim()}”` : "");
    if (suggested === chosen) reportKept();
    else reportChange({ source: "clarify", item: feedbackItem(item), suggested, chosen });
  };

  const run = async (work: () => Promise<Taken | void>, choice?: Choice) => {
    setBusy(true);
    setError(null);
    try {
      // The ticked extras first, once: a retry after a failed main step doesn't make them twice.
      // Letting an item go (archive, trash) never makes its extras: nothing was asked to be kept.
      const chosen = choice?.outcome === "trash" ? [] : extras.filter((e) => e.on && e.x.title.trim()).map((e) => e.x);
      if (chosen.length && !extrasMade.current) {
        extrasMade.current = await makeExtras(chosen, sourceNote(item));
        setExtrasLocked(true);
      }
      const taken = await work();
      judge(choice);
      const undoExtras = extrasMade.current;
      if (!undoExtras) return onCleared(taken);
      onCleared({
        text: `${taken?.text || "Done"}, plus ${chosen.length} more`,
        undo: async () => {
          await taken?.undo();
          await undoExtras();
        },
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  /** Finish the source item once what it became exists elsewhere. */
  const finishSource = async (): Promise<Taken> => ({
    text: isEmail ? "Email cleared" : isNote ? "Note sorted" : "Task completed",
    undo: await finishItem(item),
  });

  const once = async (step: () => Promise<(() => Promise<void>) | void>) => {
    if (!firstStepDone.current) madeUndo.current = (await step()) ?? null;
    firstStepDone.current = true;
  };

  /** Finish the source, with an undo that also removes what it just became. */
  const finishMade = async (text: string): Promise<Taken> => {
    const finished = await finishSource();
    return {
      text,
      undo: async () => {
        await madeUndo.current?.();
        await finished.undo();
      },
    };
  };

  // A link in the rough title would vanish with the rewrite, so it moves to the notes.
  const notes = item.detail ?? "";
  const keptNotes = () => {
    const base = desc.trim() !== notes.trim() ? desc.trim() : notes;
    const lost = linksIn(item.title).filter((u) => !base.includes(u) && !title.includes(u));
    if (base === notes && !lost.length) return null;
    return [base, ...lost].filter(Boolean).join("\n");
  };

  const source = elsewhere ? sourceNote(item) : "";

  /**
   * When a suggested task is saved with a different title, project or priority, that fix teaches the
   * AI how tasks are written here (`/api/clarify/learn`). Fire and forget: saving never waits on it.
   */
  const learn = (final: { title: string; projectId: string | null; priority: number }) => {
    if (!s) return;
    const name = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name : undefined);
    void fetch("/api/clarify/learn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        raw: plain(item.title),
        suggested: { title: titleFor("task", s), project: name(s.projectId), priority: s.priority },
        final: { title: final.title.trim(), project: name(final.projectId), priority: final.priority },
      }),
    }).catch(() => {});
  };

  const saveTask = () =>
    run(async () => {
      const { due, deadline, priority, projectId, sectionId } = fields;
      if (elsewhere) {
        await once(async () => {
          const { task } = await send(
            "/api/tasks",
            "POST",
            newTaskBody(
              title,
              { projectId, sectionId: sectionId || null, priority, deadline: deadline || null, taskLabels: addLabels, duration },
              [desc.trim(), source].filter(Boolean).join("\n\n"),
              due,
            ),
          );
          return task?.id ? () => write(`/api/tasks/${task.id}`, "DELETE") : undefined;
        });
        learn({ title, projectId, priority });
        return finishMade(isNote ? "Task added, note sorted" : "Task added, email cleared");
      }
      // An untouched date stays as it is, along with any time it already has.
      const plan = planTaskEdit(
        item,
        { title, projectId, sectionId: sectionId || null, priority, due, deadline: deadline || null, labels: addLabels, duration, notes: keptNotes() },
        inboxId,
      );
      await send(`/api/tasks/${item.id}`, "PATCH", plan.patch);
      learn({ title, projectId, priority });
      return { text: "Task saved", undo: () => write(`/api/tasks/${item.id}`, "PATCH", plan.undo) };
    }, { outcome: "task", projectId: fields.projectId || null, sectionId: fields.sectionId || null });

  const saveEvent = () => {
    if (end <= start) return setError("End time must be after start time.");
    run(async () => {
      await once(async () => {
        const { id } = await send("/api/events", "POST", {
          name: title.trim(),
          date,
          startTime: start,
          endTime: end,
          description: elsewhere ? fitNotes(source) : fitNotes(keptNotes() ?? notes) || undefined,
          ...(calendarId ? { calendarId } : {}),
        });
        return id ? () => write(`/api/events/${encodeURIComponent(id)}`, "DELETE") : undefined;
      });
      return finishMade(isEmail ? "Event added, email cleared" : isNote ? "Event added, note sorted" : "Event added, task finished");
    }, { outcome: "event", date, start });
  };

  const home = (name: string) => projects.find((p) => p.name.toLowerCase() === name)?.id;
  const moveTo = (id: string) =>
    run(async () => {
      // Renamed only when the title was changed (by the suggestion or by hand), like Waiting on.
      const renamed = title.trim() && title.trim() !== plain(item.title) ? title.trim() : undefined;
      await send(`/api/tasks/${item.id}`, "PATCH", { projectId: id, ...(renamed ? { content: renamed } : {}) });
      if (!inboxId) return;
      return {
        text: renamed ? "Renamed, moved to Someday" : "Task moved",
        undo: () => write(`/api/tasks/${item.id}`, "PATCH", { projectId: inboxId, ...(renamed ? { content: item.title } : {}) }),
      };
    }, { outcome: "someday" });
  /** Into "Waiting on", noting who and since when, dated to come back on the follow-up day. */
  const moveToWaiting = (waitingId: string) =>
    run(async () => {
      // The title field renames it only when it was changed (by a suggestion or by hand), so links in the original stay.
      const renamed = title.trim() && title.trim() !== plain(item.title) ? title : undefined;
      const plan = planWaiting(item, waitingId, waitWho.trim() ? { who: waitWho, followUp: waitFollow || null } : null, todayIso, inboxId, renamed);
      await send(`/api/tasks/${item.id}`, "PATCH", plan.patch);
      return { text: "Moved to Waiting on", undo: () => write(`/api/tasks/${item.id}`, "PATCH", plan.undo) };
    }, { outcome: "waiting", waitingWho: waitWho.trim() || undefined });
  /** File the email under `label`; after a reply that's its last step, so it counts as the reply. */
  const file = (label: string, as: Choice = { outcome: "file", label }) =>
    run(async () => {
      const { inbox } = await send(threadUrl(item), "POST", threadBody(item, { action: "file", label }));
      return { text: `Filed to ${label}`, undo: () => write(threadUrl(item), "POST", threadBody(item, { action: "restore", label, inbox })) };
    }, as);
  /** Keep the note in Notion, under the type and project chosen. */
  const keep = (type: string, projectId: string | null) =>
    run(async () => ({ text: `Kept in Notion as ${type}`, undo: await keepNote(item, type, projectId) }), {
      outcome: "file",
      notion: { type, projectId, projectName: null },
    });
  const trash = () =>
    run(async () => {
      if (isNote) {
        // Notion keeps a trashed page for 30 days, and undo brings it straight back.
        await send(noteUrl(item), "POST", { action: "trash" });
        return { text: "Note moved to Notion's trash", undo: () => write(noteUrl(item), "POST", { action: "untrash" }) };
      }
      if (!isEmail) {
        await send(`/api/tasks/${item.id}`, "DELETE");
        return;
      }
      // Email is never trashed: archive takes it off the to-do label and out of the inbox, kept in All Mail.
      const { inbox } = await send(threadUrl(item), "POST", threadBody(item, { action: "archive" }));
      return { text: "Email archived", undo: () => write(threadUrl(item), "POST", threadBody(item, { action: "restore", inbox: inbox !== false })) };
    }, { outcome: "trash" });
  const waitingId = home("waiting on");
  const somedayId = home("someday");
  const hasWaitingLabel = labels.some((l) => l.name === "Waiting On");

  const homes: Homes = { waitingId, somedayId };
  const view = s ? describeSuggestion(item, s, { projects, todayIso, sections, calendars, homes }) : null;
  // A task is checked as the editor shows it now, so picking the missing project makes it ready.
  const blocked = !s ? null : s.outcome === "task" ? (!title.trim() ? "It needs a title." : fields.projectId ? null : "Pick a project first.") : blocker(item, s, homes, canReply);
  /** The editable title: the task editor's, or the card's own field. */
  const focusTitle = (select = false) => {
    const el = decide.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(".clarify__title-edit, .tcomp__name");
    if (!el) return false;
    el.focus();
    if (select) el.select();
    return true;
  };
  /** The suggestion leads; the form opens on "Change", or when there's nothing to accept. */
  const formOpen = editing || !s || asking;
  // A long email or note shows its first lines; the rest is a click away, not a scroll box.
  const long = Boolean(body && (body.length > 600 || body.split("\n").length > 9));

  /** The task as the Todoist-style composer shows it, from the same state the save reads. */
  const composed: ComposerTask = {
    content: title,
    description: desc,
    due: fields.due,
    deadline: fields.deadline,
    priority: fields.priority,
    projectId: fields.projectId,
    sectionId: fields.sectionId,
    labels: addLabels,
    duration,
  };
  const compose = (p: Partial<ComposerTask>) => {
    touch();
    for (const k of Object.keys(p)) touch(k);
    if (p.due !== undefined) edited.current.add("date");
    if (p.content !== undefined) setTitle(p.content);
    if (p.description !== undefined) setDesc(p.description);
    if (p.labels !== undefined) setAddLabels(p.labels);
    if (p.duration !== undefined) setDuration(p.duration);
    const f: Partial<TaskFields> = {};
    for (const k of ["due", "deadline", "priority", "projectId", "sectionId"] as const) if (p[k] !== undefined) Object.assign(f, { [k]: p[k] });
    if (Object.keys(f).length) setFields((x) => ({ ...x, ...f }));
    // Typed words ("fri 3pm") aren't a date the event form can use.
    if (p.due !== undefined) setDate(/^\d{4}-\d{2}-\d{2}/.exec(p.due)?.[0] ?? "");
  };
  const taskSave = isEmail ? "Add task, clear email" : isNote ? "Add task, sort note" : "Save task";
  const composer = (label: string) => (
    <TaskComposer
      value={composed}
      onChange={compose}
      todayIso={todayIso}
      needsProject
      fixedLabels={item.labels ?? []}
      disabled={busy}
      busy={busy}
      submitLabel={label}
      onSubmit={saveTask}
    />
  );

  /** Do what the suggestion says, with the form as the suggestion filled it. */
  const accept = () => {
    if (!s || busy) return;
    if (blocked) {
      setError(blocked);
      return;
    }
    switch (s.outcome) {
      case "task":
        return saveTask();
      case "event":
        return saveEvent();
      case "reply":
        setOutcome("reply");
        setEditing(true);
        return;
      case "waiting":
        return waitingId && moveToWaiting(waitingId);
      case "someday":
        return somedayId && moveTo(somedayId);
      case "file":
        return s.notion ? keep(s.notion.type, s.notion.projectId) : s.label ? file(s.label) : undefined;
      case "done":
        return run(finishSource, { outcome: "done" });
      case "trash":
        return isEmail ? trash() : setConfirming(true);
    }
  };
  /** Back from the form to the suggestion, as it was suggested. */
  const useSuggestion = () => {
    if (!s) return;
    touched.current = false;
    edited.current = new Set();
    setError(null);
    setConfirming(false);
    fillFrom(s);
    setEditing(false);
  };

  /**
   * Something other than the suggestion, from the card's "Or" row: what needs nothing more happens
   * at once (with undo), File shows the labels right there, and the rest opens the form set to it.
   */
  const quick = (key: Outcome) => {
    if (busy) return;
    setError(null);
    setQuickFile(false);
    if (key === "done") return run(finishSource, { outcome: "done" });
    if (key === "trash" && isEmail) return trash();
    if (key === "someday" && somedayId) return moveTo(somedayId);
    if (key === "waiting" && waitingId && !waitWho.trim()) return moveToWaiting(waitingId);
    if (key === "file" && isEmail && !item.account) return setQuickFile(true);
    touch();
    pickOutcome(key);
    setEditing(true);
  };


  const trashName = isEmail ? "Archive" : elsewhere ? "Trash" : "Delete";
  const choices: { key: Outcome; name: string }[] = [
    { key: "task", name: "Task" },
    { key: "event", name: "Event" },
    ...(canReply ? [{ key: "reply" as const, name: "Reply" }] : []),
    ...(isEmail && !item.account ? [{ key: "file" as const, name: "File" }] : []),
    ...(isNote && noteChoices?.types.length ? [{ key: "file" as const, name: "Keep in Notion" }] : []),
    ...(item.kind === "task" && waitingId ? [{ key: "waiting" as const, name: "Waiting on" }] : []),
    ...(item.kind === "task" && somedayId ? [{ key: "someday" as const, name: "Someday" }] : []),
    { key: "done", name: "Already done" },
    { key: "trash", name: trashName },
  ];
  /** The card's "Or" row: every other choice, one click away. */
  const others = s ? choices.filter((c) => c.key !== s.outcome) : [];

  // A accepts, C changes, and a letter picks an "Or" choice (T, E, R, F, W, S, D, X), from anywhere in Clarify but a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest?.(".clarify") || el.matches("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey || !characterKeyAllowed(e)) return;
      // The task editor's chips and menus keep their keys: D or X there must not finish the item.
      if (el.closest(".tcomp, [role=menu], [role=dialog]")) return;
      const key = e.key.toLowerCase();
      if (key === "a" && !formOpen && !confirming) {
        e.preventDefault();
        accept();
      } else if (key === "c" && !formOpen) {
        e.preventDefault();
        // A task, waiting or someday card edits in place: C goes straight to its title. The rest open the form.
        if (!(s && ["task", "waiting", "someday"].includes(s.outcome) && focusTitle(true))) setEditing(true);
      } else if (!formOpen && !confirming && s && QUICK_KEYS[key]) {
        const pick = others.find((c) => c.key === QUICK_KEYS[key]);
        if (pick) {
          e.preventDefault();
          quick(pick.key);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="clarify__grid">
      <article className="clarify__item">
        <div className="clarify__meta">
          <span className="clarify__kind">{sourceName(item)}</span>
          <span>{age(item.addedAt)}</span>
          {isEmail ? (
            <a href={mailLink(item)} target="_blank" rel="noreferrer">
              Open in Gmail
            </a>
          ) : isNote ? (
            item.url ? (
              <a href={item.url} target="_blank" rel="noreferrer">
                Open in Notion
              </a>
            ) : null
          ) : (
            <a href={`https://app.todoist.com/app/task/${item.id}`} target="_blank" rel="noreferrer">
              Open in Todoist
            </a>
          )}
        </div>
        <h3
          className="clarify__raw"
          title="Click to rename"
          onClick={(e) => {
            // A link in the title still opens; anywhere else goes to the title you can edit.
            if (!(e.target as HTMLElement).closest("a")) focusTitle();
          }}
        >
          <Linked text={item.title} />
        </h3>
        {item.from ? <p className="clarify__from">From {item.from}</p> : null}
        {body === null ? (
          <p className="clarify__note">{isNote ? "Loading the note…" : "Loading the email…"}</p>
        ) : body ? (
          <>
            <div className={`clarify__body${long && !fullBody ? " clarify__body--clamped" : ""}`} onMouseUp={grabSelection} onKeyUp={grabSelection} onTouchEnd={grabSelection}>
              <Linked text={body} />
            </div>
            {picked ? (
              <button type="button" className="clarify__link clarify__use-title" onMouseDown={(e) => e.preventDefault()} onClick={usePicked}>
                Use “{picked.length > 48 ? `${picked.slice(0, 46)}…` : picked}” as the title
              </button>
            ) : null}
            {picked && outcome !== "trash" && outcome !== "reply" ? (
              <button type="button" className="clarify__link clarify__use-title" onMouseDown={(e) => e.preventDefault()} onClick={addPicked}>
                Add it as another task
              </button>
            ) : null}
            {long ? (
              <button type="button" className="clarify__more" aria-expanded={fullBody} onClick={() => setFullBody((f) => !f)}>
                {fullBody ? "Show less" : isNote ? "Show the whole note" : isEmail ? "Show the whole email" : "Show all the notes"}
              </button>
            ) : null}
          </>
        ) : null}
      </article>

      <section ref={decide} className="clarify__decide" aria-label="What this becomes" tabIndex={-1}>
        {thinking && !editing ? (
          <div className="clarify__suggest clarify__suggest--wait" role="status">
            <span>Reading this one…</span>
            <button type="button" className="clarify__link" onClick={() => setEditing(true)}>
              Sort it myself
            </button>
          </div>
        ) : null}
        {asking ? (
          <div className="clarify__suggest clarify__suggest--wait" role="status">
            Thinking about your answer…
          </div>
        ) : s?.ask ? (
          <AskBlock key={s.ask.question} ask={s.ask} round={answered + 1} busy={busy} onAnswer={answerWith} onDrop={onDropAsk} />
        ) : null}
        {askNote && !asking && !s?.ask ? <p className="clarify__note">{askNote}</p> : null}
        {aiError ? (
          <div className="clarify__suggest clarify__suggest--failed" role="status">
            <span>No suggestion: {aiError} You can still sort it yourself below.</span>
            <button type="button" className="rq__btn rq__btn--sm" onClick={onRetryAi}>
              Try again
            </button>
          </div>
        ) : null}

        {s && view && !asking && !formOpen ? (
          <div className={`clarify__suggest oc oc--${ocKey(s.outcome, item.kind)}${s.outcome === "trash" && !isEmail ? " clarify__suggest--trash" : ""}`}>
            <p className="clarify__suggest-kicker">
              <span className="oc__tag">{OC_NAME[ocKey(s.outcome, item.kind)]}</span>
              {s.ask ? "Best guess so far" : "Suggested"}
            </p>
            {s.outcome === "task" ? (
              composer(acceptLabel(item, s))
            ) : (
              <>
                <p className="clarify__suggest-head">{view.headline}</p>
                {s.outcome === "event" || s.outcome === "waiting" || s.outcome === "someday" ? (
                  <input
                    className="clarify__title-edit"
                    value={title}
                    maxLength={140}
                    aria-label={s.outcome === "event" ? "Event name" : "Task name"}
                    disabled={busy}
                    onChange={(e) => {
                      touch("content");
                      setTitle(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        accept();
                      } else if (e.key === "Escape" && edited.current.has("content")) {
                        // The first Esc puts the suggested title back; the next leaves the field.
                        e.preventDefault();
                        e.stopPropagation();
                        edited.current.delete("content");
                        setTitle(titleFor(s.outcome, s));
                      }
                    }}
                  />
                ) : null}
              </>
            )}
            {s.outcome !== "task" && view.details.length ? (
              <ul className="clarify__facts">
                {view.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : null}
            {view.extras.length || extras.some((e) => e.mine) ? (
              <ul className="clarify__facts clarify__facts--also" aria-label="Also makes">
                {view.extras.map((x) => (
                  <li key={x}>Also: {x}</li>
                ))}
                {extras.map((e, i) =>
                  e.mine ? (
                    <li key={`mine-${i}`}>
                      Also: task “{e.x.title}”{" "}
                      <button
                        type="button"
                        className="clarify__link"
                        aria-label={`Don't make “${e.x.title}”`}
                        disabled={busy || extrasLocked}
                        onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}
                      >
                        ×
                      </button>
                    </li>
                  ) : null,
                )}
              </ul>
            ) : null}
            {s.clash ? <p className="clarify__clash">Overlaps {s.clash}. You can still add it.</p> : null}
            {s.reason ? <p className="clarify__why">Why: {s.reason}</p> : null}
            <p className="clarify__fate">{blocked ?? view.fate}</p>
            {error ? <p className="taskedit__error">{error}</p> : null}
            {confirming ? (
              <div className="clarify__actions" role="group" aria-label="Confirm">
                <button type="button" className="rq__btn rq__btn--danger clarify__go" disabled={busy} onClick={trash}>
                  {busy ? "Working…" : `Yes, ${trashName.toLowerCase()} it`}
                </button>
                <button type="button" className="rq__btn" disabled={busy} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            ) : s.outcome === "task" ? null : (
              <div className="clarify__actions">
                {blocked ? (
                  <button type="button" className="rq__btn rq__btn--primary clarify__go" disabled={busy} onClick={() => setEditing(true)}>
                    Fill in the rest
                  </button>
                ) : (
                  <button type="button" className="rq__btn rq__btn--primary clarify__go" disabled={busy} onClick={accept} title="Press A">
                    {busy ? "Working…" : acceptLabel(item, s)}
                  </button>
                )}
                {blocked ? null : (
                  <button type="button" className="rq__btn" disabled={busy} onClick={() => setEditing(true)} title="Press C">
                    Change
                  </button>
                )}
              </div>
            )}
            {!confirming && others.length ? (
              <div className="clarify__or" role="group" aria-label="Or do something else">
                <span className="clarify__or-label">Or</span>
                {others.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`clarify__alt oc oc--${ocKey(c.key, item.kind)}${quickFile && c.key === "file" ? " is-on" : ""}`}
                    disabled={busy}
                    aria-expanded={c.key === "file" && isEmail && !item.account ? quickFile : undefined}
                    title={`${quickHint(c.key, isEmail)} (${keyFor(c.key)})`}
                    onClick={() => (c.key === "file" && quickFile ? setQuickFile(false) : quick(c.key))}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            ) : null}
            {quickFile && !confirming ? (
              <div className="clarify__or-labels rq__move" role="group" aria-label="File under">
                {labels.map((l) => (
                  <button key={l.name} type="button" className="rq__chip" disabled={busy} onClick={() => file(l.name)}>
                    {l.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {formOpen && !asking ? (
          <div className="clarify__form">
            <div className="clarify__form-head">
              <p className="clarify__form-q" id={`what-${item.id}`}>
                What is it?
              </p>
              {s && editing ? (
                <button type="button" className="clarify__link" disabled={busy} onClick={useSuggestion}>
                  Use the suggestion
                </button>
              ) : null}
            </div>
            <div className="clarify__choices" role="radiogroup" aria-labelledby={`what-${item.id}`}>
              {choices.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={outcome === c.key}
                  className={`clarify__pick oc oc--${ocKey(c.key, item.kind)}${outcome === c.key ? " is-on" : ""}${c.key === "trash" && !isEmail ? " clarify__pick--trash" : ""}`}
                  disabled={busy}
                  onClick={() => {
                    touch();
                    setConfirming(false);
                    pickOutcome(c.key);
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>

            {outcome === "event" ? (
              <input
                className="taskedit__name"
                value={title}
                maxLength={140}
                aria-label="Event name"
                placeholder="Event name"
                disabled={busy}
                onChange={(e) => {
                  touch("content");
                  setTitle(e.target.value);
                }}
              />
            ) : null}

            {outcome === "task" ? composer(taskSave) : null}

            {outcome === "event" ? (
              <>
                <div className="taskedit__row3">
                  <label className="taskedit__field">
                    <span className="taskedit__label">Date</span>
                    <input type="date" className="taskedit__text" value={date} min={todayIso} disabled={busy} onChange={(e) => { touch("date"); setDate(e.target.value); }} />
                  </label>
                  <label className="taskedit__field">
                    <span className="taskedit__label">Start</span>
                    <input type="time" className="taskedit__text" value={start} disabled={busy} onChange={(e) => { touch("start"); setStart(e.target.value); setEnd(plusHour(e.target.value)); }} />
                  </label>
                  <label className="taskedit__field">
                    <span className="taskedit__label">End</span>
                    <input type="time" className="taskedit__text" value={end} disabled={busy} onChange={(e) => { touch("start"); setEnd(e.target.value); }} />
                  </label>
                </div>
                {calendars.length > 1 ? (
                  <label className="taskedit__field">
                    <span className="taskedit__label">Calendar</span>
                    <select className="taskedit__text" value={calendarId} disabled={busy} onChange={(e) => { touch(); setCalendarId(e.target.value); }}>
                      {calendars.map((c, i) => (
                        <option key={c.id} value={i === 0 ? "" : c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {clash ? (
                  <p className="clarify__clash" role="status">
                    Overlaps {clash}. You can still add it.
                  </p>
                ) : null}
              </>
            ) : null}

            {outcome === "reply" && item.messageId ? (
              <DraftPanel id={item.messageId} fileAfter={hasWaitingLabel ? "Waiting On" : undefined} onFile={(label) => file(label, { outcome: "reply" })} />
            ) : null}

            {outcome === "file" && isNote && noteChoices ? (
              <>
                <div className="clarify__labels" role="group" aria-label="Type">
                  {noteChoices.types.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`rq__chip${noteType === t ? " is-on" : ""}`}
                      aria-pressed={noteType === t}
                      disabled={busy}
                      onClick={() => {
                        touch();
                        setNoteType(t);
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {noteChoices.projects.length ? (
                  <label className="taskedit__field">
                    <span className="taskedit__label">Project</span>
                    <select
                      className="taskedit__text"
                      value={noteProject}
                      disabled={busy}
                      onChange={(e) => {
                        touch();
                        setNoteProject(e.target.value);
                      }}
                    >
                      <option value="">No project</option>
                      {noteChoices.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            ) : null}

            {outcome === "file" && !isNote ? (
              <>
                <p className="clarify__fate">Pick a label: the email goes there and leaves your to-do label.</p>
                <div className="rq__move">
                  {labels.map((l) => (
                    <button key={l.name} type="button" className="rq__chip" disabled={busy} onClick={() => file(l.name)}>
                      {l.name}
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {outcome === "waiting" && waitingId ? (
              <div className="taskedit__row2">
                <label className="taskedit__field">
                  <span className="taskedit__label">Waiting on</span>
                  <input className="taskedit__text" value={waitWho} maxLength={60} placeholder="Who has to act?" disabled={busy} onChange={(e) => { touch("waiting"); setWaitWho(e.target.value); }} />
                </label>
                <label className="taskedit__field">
                  <span className="taskedit__label">Check back</span>
                  <input type="date" className="taskedit__text" value={waitFollow} min={todayIso} disabled={busy} onChange={(e) => { touch("waiting"); setWaitFollow(e.target.value); }} />
                </label>
              </div>
            ) : null}

            {outcome === "someday" || outcome === "done" || outcome === "trash" ? (
              <p className="clarify__fate">
                {sourceFate(item, outcome)}
                {outcome === "trash" && item.kind === "task" ? " This can't be undone." : ""}
              </p>
            ) : null}

            {extras.length && outcome !== "trash" && outcome !== "reply" ? (
              <fieldset className="clarify__also">
                <legend className="taskedit__label">Also make</legend>
                {extras.map((e, i) => (
                  <div key={i} className="clarify__also-row">
                    <input
                      type="checkbox"
                      checked={e.on}
                      disabled={busy || extrasLocked}
                      aria-label={`Also make: ${e.x.title}`}
                      onChange={() => {
                        touch();
                        setExtras((xs) => xs.map((y, j) => (j === i ? { ...y, on: !y.on } : y)));
                      }}
                    />
                    <span className="clarify__also-kind">{e.x.outcome === "task" ? "Task" : "Event"}</span>
                    <input
                      className="taskedit__text"
                      value={e.x.title}
                      maxLength={140}
                      disabled={busy || !e.on || extrasLocked}
                      aria-label="Title"
                      onChange={(ev) => {
                        touch();
                        const title = ev.target.value;
                        setExtras((xs) => xs.map((y, j) => (j === i ? { ...y, x: { ...y.x, title } } : y)));
                      }}
                    />
                    <span className="clarify__also-when">
                      {[
                        e.x.outcome === "task" ? projects.find((p) => p.id === e.x.projectId)?.name ?? "Inbox" : "",
                        e.x.date ? `${e.x.date}${e.x.start ? ` ${e.x.start}` : ""}` : "",
                        e.x.clash ? `overlaps ${e.x.clash}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                ))}
              </fieldset>
            ) : null}

            {error ? <p className="taskedit__error">{error}</p> : null}

            {outcome === "task" ? null : outcome === "event" ? (
              <button type="button" className="taskedit__done" disabled={busy || !title.trim() || !date || !start || !end} onClick={saveEvent}>
                {busy ? "Saving…" : isEmail ? "Add to calendar, clear email" : isNote ? "Add to calendar, sort note" : "Add to calendar, finish task"}
              </button>
            ) : outcome === "file" && isNote ? (
              <button type="button" className="taskedit__done" disabled={busy || !noteType} onClick={() => noteType && keep(noteType, noteProject || null)}>
                {busy ? "Saving…" : "Keep in Notion"}
              </button>
            ) : outcome === "waiting" && waitingId ? (
              <button type="button" className="taskedit__done" disabled={busy} onClick={() => moveToWaiting(waitingId)}>
                {busy ? "Saving…" : "Move to Waiting on"}
              </button>
            ) : outcome === "someday" && somedayId ? (
              <button type="button" className="taskedit__done" disabled={busy} onClick={() => moveTo(somedayId)}>
                {busy ? "Saving…" : "Move to Someday"}
              </button>
            ) : outcome === "done" ? (
              <button type="button" className="taskedit__done" disabled={busy} onClick={() => run(finishSource, { outcome: "done" })}>
                {busy ? "Saving…" : "Mark done"}
              </button>
            ) : outcome === "trash" ? (
              <button type="button" className={`taskedit__done${isEmail ? "" : " clarify__danger"}`} disabled={busy} onClick={trash}>
                {busy ? "Working…" : `${trashName} it`}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="clarify__nav">
          {onLater ? (
            <button type="button" className="rq__btn" disabled={busy} onClick={onLater} title="Hide it until tomorrow (L)">
              Later
            </button>
          ) : null}
          <span className="clarify__keys" aria-hidden="true">
            {escArmed
              ? "Esc again leaves Clarify and drops the changes on this item"
              : formOpen
                ? "J / K to move · ? all keys"
                : "A accept · C edit · click the title to rename · T E R F W S D X for the rest · J / K to move · ? all keys"}
          </span>
          {onNext ? (
            <button type="button" className="rq__btn clarify__skip" disabled={busy} onClick={onNext} title="Skip for now (J; K goes back)">
              Skip →
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/**
 * The model's question: tap an answer (or press 1–4), type your own, or keep the guess. Targets
 * are 44px for touch. The first answer takes focus when the question appears, if focus was
 * already in Clarify, so keys keep working without reaching for the mouse.
 */
function AskBlock({
  ask,
  round,
  busy,
  onAnswer,
  onDrop,
}: {
  ask: NonNullable<Suggestion["ask"]>;
  round: number;
  busy: boolean;
  onAnswer: (text: string) => void;
  onDrop: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState("");
  const id = useId();

  useEffect(() => {
    const active = document.activeElement;
    const inClarify = active === document.body || Boolean(active?.closest(".clarify"));
    if (inClarify && !active?.matches("input, textarea, select")) ref.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={ref} className="clarify__ask" role="group" aria-labelledby={id}>
      <p id={id} className="clarify__ask-q">
        {ask.question}
        {round > 1 ? <span className="clarify__ask-round"> · question {round} of {MAX_ROUNDS}</span> : null}
      </p>
      <div className="clarify__ask-choices">
        {ask.choices.map((c, i) => (
          <button key={c} type="button" className="clarify__choice" disabled={busy} onClick={() => onAnswer(c)} title={`Press ${i + 1}`}>
            {c}
          </button>
        ))}
      </div>
      <form
        className="clarify__ask-own"
        onSubmit={(e) => {
          e.preventDefault();
          if (own.trim()) onAnswer(own);
        }}
      >
        <input
          className="taskedit__text"
          value={own}
          maxLength={300}
          placeholder="Or type an answer"
          aria-label={`Your answer to: ${ask.question}`}
          disabled={busy}
          onChange={(e) => setOwn(e.target.value)}
        />
        <button type="submit" className="rq__btn" disabled={busy || !own.trim()}>
          Answer
        </button>
      </form>
      <button type="button" className="clarify__ask-drop" disabled={busy} onClick={onDrop}>
        Skip the question, use the guess
      </button>
    </div>
  );
}
