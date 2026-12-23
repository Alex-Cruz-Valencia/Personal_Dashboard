"use client";

import { useEffect, useRef, useState } from "react";
import { TaskComposer, type ComposerTask } from "@/components/TaskComposer";
import { labBlocker, labOutcomes, outcomeName, type LabDraft, type LabEntry } from "@/lib/clarify-lab";
import type { ShapeProps } from "./ClarifyLab";
import { ageText, hasTitle, OutcomeFields, sourceLabel, SourceText, useDrafts, Why } from "./parts";

const toComposer = (d: LabDraft): ComposerTask => ({
  content: d.title,
  description: "",
  due: d.due,
  deadline: d.deadline,
  priority: d.priority,
  projectId: d.projectId,
  sectionId: d.sectionId,
  labels: d.labels,
  duration: d.duration,
});

/**
 * Shape 1, "everything is the editor": one item at a time, opened straight into its editor with the
 * AI's guess already in the fields. The outcome is a row of chips above the editor, never a separate
 * card to accept or "change". Keys: 1–8 pick the outcome, ⌘/Ctrl+Enter finishes, J/K move, L later.
 */
export function LabEditor({ entries, ctx, onDone, onLater }: ShapeProps) {
  const [openId, setOpenId] = useState<string | undefined>(entries[0]?.item.id);
  const [error, setError] = useState("");
  const drafts = useDrafts(entries);
  const root = useRef<HTMLDivElement>(null);

  const found = entries.findIndex((e) => e.item.id === openId);
  const index = Math.max(0, found);
  const entry = entries[index];
  const d = entry ? drafts.get(entry) : null;
  const outcomes = entry ? labOutcomes(entry.item) : [];
  const move = (to: string | undefined) => {
    setError("");
    setOpenId(to);
  };
  const neighbour = () => entries[index + 1]?.item.id ?? entries[index - 1]?.item.id;

  const finish = () => {
    if (!entry || !d) return;
    const why = labBlocker(d);
    if (why) {
      setError(why);
      return;
    }
    move(neighbour());
    onDone(entry.item.id, d);
  };

  // Each item opens with its title focused, ready to retype.
  const shown = entry?.item.id;
  useEffect(() => {
    root.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(".lab-ed__title, .tcomp__name")?.focus({ preventScroll: true });
  }, [shown]);

  // Keys work wherever focus is (a closed menu leaves it on the page), reading this render's state.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e) => {
      if (!entry || !d || e.defaultPrevented) return;
      const inField = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=menu], [role=dialog]");
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        finish();
        return;
      }
      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= outcomes.length) {
        e.preventDefault();
        drafts.pick(entry, outcomes[n - 1]);
      } else if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const next = entries[index + (e.key === "j" ? 1 : -1)];
        if (next) move(next.item.id);
      } else if (e.key === "l") {
        e.preventDefault();
        move(neighbour());
        onLater(entry.item.id);
      }
    };
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  if (!entry || !d) return null;
  const patch = (p: Partial<LabDraft>) => {
    setError("");
    drafts.patch(entry, p);
  };

  return (
    <div
      ref={root}
      className="lab-ed"
    >
      <ol className="lab-ed__queue" aria-label="Queue">
        {entries.map((e, i) => (
          <li key={e.item.id}>
            <button type="button" className={`lab-ed__qitem${e.item.id === entry.item.id ? " is-open" : ""}`} aria-current={e.item.id === entry.item.id} onClick={() => move(e.item.id)}>
              <span className="lab-ed__qtitle">{drafts.get(e).title || e.item.title}</span>
              <span className="lab-ed__qmeta">
                {i + 1}. {outcomeName(drafts.get(e).outcome, e.item)}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <section className="lab-ed__main" aria-label={entry.item.title}>
        <p className="lab-meta">
          {sourceLabel(entry.item)} · {ageText(entry.item.addedAt, ctx.at)} · <span className="lab-meta__was">was “{entry.item.title}”</span>
        </p>
        <SourceText entry={entry} onTitle={hasTitle(d.outcome) ? (title) => patch({ title }) : undefined} />

        <div className="lab-chips" role="radiogroup" aria-label="What it becomes">
          {outcomes.map((o, i) => (
            <button key={o} type="button" role="radio" aria-checked={d.outcome === o} className={`lab-chip${d.outcome === o ? " is-on" : ""}`} data-outcome={o} onClick={() => drafts.pick(entry, o)}>
              {outcomeName(o, entry.item)}
              <kbd>{i + 1}</kbd>
            </button>
          ))}
        </div>

        {d.outcome === "task" ? (
          <TaskComposer
            key={entry.item.id}
            value={toComposer(d)}
            onChange={(p) => {
              const { content, description: _drop, ...rest } = p; // eslint-disable-line @typescript-eslint/no-unused-vars
              patch({ ...rest, ...(content !== undefined ? { title: content } : {}) });
            }}
            todayIso={ctx.todayIso}
            onSubmit={finish}
            submitLabel={entry.item.kind === "task" ? "Save task" : "Add task"}
            needsProject
          />
        ) : (
          <div className="lab-ed__form">
            {hasTitle(d.outcome) ? (
              <input
                className="lab-ed__title"
                aria-label="Title"
                value={d.title}
                onChange={(e) => patch({ title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    finish();
                  }
                }}
              />
            ) : (
              <p className="lab-ed__plain">{plain(entry, d.outcome)}</p>
            )}
            <div className="lab-row">
              <OutcomeFields entry={entry} d={d} ctx={ctx} patch={patch} />
            </div>
            <div className="lab-ed__actions">
              <button type="button" className="lab-btn lab-btn--go" onClick={finish}>
                {outcomeName(d.outcome, entry.item)} <kbd>⌘↵</kbd>
              </button>
            </div>
          </div>
        )}
        {error ? (
          <p className="lab-error" role="alert">
            {error}
          </p>
        ) : null}
        <Why entry={entry} />
        <div className="lab-ed__foot">
          <button
            type="button"
            className="lab-link"
            onClick={() => {
              move(neighbour());
              onLater(entry.item.id);
            }}
          >
            Later <kbd>L</kbd>
          </button>
          <span className="lab-hint">1–{outcomes.length} pick · ⌘↵ finish · J / K move · select words in the email to use them as the title</span>
        </div>
      </section>
    </div>
  );
}

function plain(entry: LabEntry, o: LabDraft["outcome"]): string {
  if (o === "reply") return "Opens a reply draft in Gmail. Nothing is sent.";
  if (o === "done") return entry.item.kind === "email" ? "Nothing to do: clears the email." : "Marks it finished.";
  if (o === "trash") return entry.item.kind === "email" ? "Archives the email." : entry.item.kind === "note" ? "Moves the note to Notion's trash." : "Deletes the task.";
  if (o === "file") return entry.item.kind === "note" ? "Keeps the note in Notion, typed." : "Files the email under a label.";
  return "";
}
