"use client";

import "./lab.css";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore, type ComponentType } from "react";
import { SAMPLE_CALENDARS, SAMPLE_LABELS, SAMPLE_PROJECTS, SAMPLE_SECTIONS, sampleClarifyItems, sampleNoteBody, sampleSuggestion } from "@/lib/clarify-sample";
import type { LabContext, LabDraft, LabEntry } from "@/lib/clarify-lab";
import { wouldDo } from "@/lib/clarify-lab";
import type { WritableCalendar } from "@/lib/llm/clarify-parse";
import { forgetTaskMeta, primeTaskMeta } from "@/lib/task-meta";
import { LabEditor } from "./LabEditor";
import { LabList } from "./LabList";
import { LabInPlace } from "./LabInPlace";

/** What every prototype shape gets: the queue still to do, and two ways an item leaves it. */
export interface ShapeProps {
  entries: LabEntry[];
  ctx: LabContext & { labels: string[]; calendars: WritableCalendar[]; /** The run's start, for "N days" ages. */ at: number };
  /** The item is finished as this draft says (nothing is written; the lab logs what would happen). */
  onDone: (id: string, draft: LabDraft) => void;
  /** Hide it until tomorrow. */
  onLater: (id: string) => void;
}

const SHAPES: { id: string; name: string; blurb: string; C: ComponentType<ShapeProps> }[] = [
  { id: "editor", name: "Everything is the editor", blurb: "One item at a time; each is a prefilled Todoist-style editor, and the outcome is a chip.", C: LabEditor },
  { id: "list", name: "List mode", blurb: "The whole queue as Todoist rows: rename in place, AI fields as chips, Enter commits a row.", C: LabList },
  { id: "inplace", name: "In place", blurb: "No mode: Inbox tasks sit in the task list and to-do emails in Messages, each with the AI's suggestion one click away.", C: LabInPlace },
];

function localIso(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The sample queue, as Clarify would open it: notes carry their text, every item its canned suggestion. */
function sampleQueue(now: number): { entries: LabEntry[]; todayIso: string } {
  const todayIso = localIso(now);
  const entries = sampleClarifyItems(now).map((item) => ({
    item: item.kind === "note" ? { ...item, detail: sampleNoteBody(item.id) } : item,
    s: sampleSuggestion(item.id, [], todayIso),
  }));
  return { entries, todayIso };
}

interface Run {
  /** 0 until the first Start over: the page's own load time stands in. */
  startedAt: number;
  done: string[];
  log: { id: string; title: string; text: string }[];
  clicks: number;
  keys: number;
}

const noSubscribe = () => () => {};
/** When this page loaded in the browser: the first run's start. */
const firstLoad = typeof window === "undefined" ? 0 : Date.now();

/** Prototype shapes for Clarify on one sample queue, with a click/key/time tally to compare them. */
export function ClarifyLab({ initialShape }: { initialShape?: string }) {
  // The editor's project menu must offer the sample projects, not the account's.
  // Primed in the browser only, and forgotten on the way out so My day's editors list the real projects.
  useState(() => typeof window !== "undefined" && primeTaskMeta({ projects: SAMPLE_PROJECTS, sections: SAMPLE_SECTIONS, labels: SAMPLE_LABELS }));
  useEffect(() => forgetTaskMeta, []);
  const [shape, setShape] = useState(SHAPES.find((s) => s.id === initialShape)?.id ?? SHAPES[0].id);
  // A run: when it started, what's been finished, and the tally. Dates depend on the viewer's clock and
  // time zone, so the queue is built only in the browser (`mounted`), never on the server.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [run, setRun] = useState<Run>(() => ({ startedAt: 0, done: [], log: [], clicks: 0, keys: 0 }));
  const [now, setNow] = useState(0);
  const started = run.startedAt || (mounted ? firstLoad : 0);
  const queue = useMemo(() => (started ? sampleQueue(started) : null), [started]);
  const entries = queue ? queue.entries.filter((e) => !run.done.includes(e.item.id)) : null;
  const left = entries?.length ?? 0;

  // The clock in the tally moves once a second while there's still something to do.
  useEffect(() => {
    if (!left) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [left]);

  // Only ever called from a click (Start over, a shape tab).
  // Every key on the page counts toward the tally, wherever focus is.
  useEffect(() => {
    if (!started) return;
    const k = (e: KeyboardEvent) => {
      if (!e.repeat && !["Shift", "Meta", "Control", "Alt"].includes(e.key)) setRun((r) => ({ ...r, startedAt: started, keys: r.keys + 1 }));
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [started]);

  const restart = () => {
    const t = Date.now(); // eslint-disable-line react-hooks/purity
    setRun({ startedAt: t, done: [], log: [], clicks: 0, keys: 0 });
    setNow(t);
  };
  const pick = (id: string) => {
    setShape(id);
    restart();
    const url = new URL(window.location.href);
    url.searchParams.set("shape", id);
    window.history.replaceState(null, "", url);
  };

  const current = SHAPES.find((s) => s.id === shape) ?? SHAPES[0];
  const ctx = queue ? { projects: SAMPLE_PROJECTS, sections: SAMPLE_SECTIONS, todayIso: queue.todayIso, labels: SAMPLE_LABELS, calendars: SAMPLE_CALENDARS, at: started } : null;
  const leave = (id: string, text: string) => {
    const entry = entries?.find((e) => e.item.id === id);
    if (!entry) return;
    setRun((r) => ({ ...r, startedAt: started, done: [...r.done, id], log: [{ id, title: entry.item.title, text }, ...r.log] }));
    setNow(Date.now());
  };
  const seconds = started && now > started ? Math.round((now - started) / 1000) : 0;
  const tally = run;
  const log = run.log;

  return (
    <div className="lab__page">
      <header className="lab__head">
        <div>
          <h1 className="lab__title">Clarify lab</h1>
          <p className="lab__sub">Three prototype shapes on the same nine sample items. Nothing here is saved or sent: finishing an item only logs what the real Clarify would do.</p>
        </div>
        <Link className="lab__back" href="/">
          ← My day
        </Link>
      </header>

      <nav className="lab__tabs" aria-label="Shapes">
        {SHAPES.map((s) => (
          <button key={s.id} type="button" className={`lab__tab${s.id === shape ? " is-on" : ""}`} aria-pressed={s.id === shape} onClick={() => pick(s.id)}>
            {s.name}
          </button>
        ))}
      </nav>
      <p className="lab__blurb">{current.blurb}</p>

      <div className="lab__tally" role="status">
        <span>
          <b>{left}</b> left
        </span>
        <span>
          <b>{tally.clicks}</b> clicks
        </span>
        <span>
          <b>{tally.keys}</b> keys
        </span>
        <span>
          <b>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</b>
        </span>
        <button type="button" className="lab__reset" onClick={restart}>
          Start over
        </button>
      </div>

      <div
        className="lab__stage"
        onPointerDownCapture={() => setRun((r) => ({ ...r, startedAt: started, clicks: r.clicks + 1 }))}
      >
        {entries && ctx ? (
          left ? (
            <current.C
              key={`${shape}:${started}`}
              entries={entries}
              ctx={ctx}
              onDone={(id, draft) => {
                const entry = entries.find((e) => e.item.id === id);
                if (entry) leave(id, wouldDo(entry.item, draft, ctx));
              }}
              onLater={(id) => leave(id, "Later: back tomorrow")}
            />
          ) : (
            <p className="lab__empty">All nine done. Compare the tally with the other shapes, then Start over.</p>
          )
        ) : null}
      </div>

      {log.length ? (
        <section className="lab__log" aria-label="What would have happened">
          <h2>What the real Clarify would have done</h2>
          <ol>
            {log.map((l) => (
              <li key={l.id}>
                <span className="lab__log-item">{l.title}</span> {l.text}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
