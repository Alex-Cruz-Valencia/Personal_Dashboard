"use client";

import { useEffect, useState, type ReactNode } from "react";
import { type TaskFields } from "./TaskMenu";
import { TaskComposer } from "./TaskComposer";

/** The Todoist menu's fields plus the rest of the task, so a new task is built the way one is edited. */
export interface TaskDraft extends TaskFields {
  content: string;
  labels: string[];
  durationMinutes: string;
  description: string;
}

export const EMPTY_DRAFT: TaskDraft = {
  content: "",
  priority: 4,
  due: "",
  projectId: "",
  sectionId: "",
  labels: [],
  deadline: "",
  durationMinutes: "",
  description: "",
};

interface Props {
  initial?: Partial<TaskDraft>;
  /** The dashboard's day, for the menu's date shortcuts. */
  todayIso: string;
  submitLabel?: string;
  /** A second add button (e.g. "Add task only"); `onAdded` is told which one was used. */
  altLabel?: string;
  /** AI helper: returns fields to overwrite (content, priority, due). */
  onFill?: () => Promise<Partial<TaskDraft>>;
  /** Run `onFill` once on open (read-only; adding still takes the click). */
  autoFill?: boolean;
  /** Extra controls above the buttons (parent owns their state). */
  extra?: ReactNode;
  onCancel?: () => void;
  /** Told whether anything's been typed, so its popover can stay open. Pass a stable function. */
  onDirty?: (dirty: boolean) => void;
  onAdded: (how: "main" | "alt") => void;
}

/** Fill in a task the way Todoist does, then add it. Nothing is written until Add. */
export function NewTaskForm({ initial, todayIso, submitLabel = "Add task", altLabel, onFill, autoFill, extra, onCancel, onDirty, onAdded }: Props) {
  const [d, setD] = useState<TaskDraft>({ ...EMPTY_DRAFT, ...initial });
  const [phase, setPhase] = useState<"edit" | "reading" | "saving">(autoFill && onFill ? "reading" : "edit");
  const [error, setError] = useState<string | null>(null);


  const busy = phase !== "edit";

  const dirty = Boolean(d.content.trim() || d.description.trim());
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);

  const fill = async () => {
    if (!onFill) return;
    setError(null);
    setPhase("reading");
    try {
      const fields = await onFill();
      setD((s) => ({ ...s, ...fields }));
    } catch (e) {
      setError((e as Error).message);
    }
    setPhase("edit");
  };

  // Mount-only on purpose: a later re-render must not overwrite what the person typed.
  useEffect(() => {
    if (!autoFill || !onFill) return;
    let alive = true;
    onFill()
      .then((fields) => alive && setD((s) => ({ ...s, ...fields })))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setPhase("edit"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (used: "main" | "alt" = "main") => {
    const content = d.content.trim();
    if (!content || busy) return;
    setError(null);
    setPhase("saving");
    try {
      const minutes = Number(d.durationMinutes);
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          content,
          todoistPriority: d.priority,
          ...(d.due.trim() ? { due: d.due.trim() } : {}),
          ...(d.sectionId ? { sectionId: d.sectionId } : d.projectId ? { projectId: d.projectId } : {}),
          ...(d.labels.length ? { labels: d.labels } : {}),
          ...(d.deadline ? { deadline: d.deadline } : {}),
          ...(minutes > 0 ? { durationMinutes: Math.round(minutes) } : {}),
          ...(d.description.trim() ? { description: d.description.trim() } : {}),
        }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't add the task.");
      onAdded(used);
    } catch (e) {
      setError((e as Error).message);
      setPhase("edit");
    }
  };

  return (
    <div className="newtask">
      {onFill ? (
        <button type="button" className="rq__btn" disabled={busy} onClick={fill}>
          {phase === "reading" ? "Reading…" : "Fill in from the email"}
        </button>
      ) : null}

      <TaskComposer
        autoFocus
        value={{
          content: d.content,
          description: d.description,
          due: d.due,
          deadline: d.deadline,
          priority: d.priority,
          projectId: d.projectId,
          sectionId: d.sectionId,
          labels: d.labels,
          duration: Number(d.durationMinutes) > 0 ? Number(d.durationMinutes) : null,
        }}
        onChange={(p) => {
          const { duration, ...rest } = p;
          setD((s) => ({ ...s, ...rest, ...(duration !== undefined ? { durationMinutes: duration ? String(duration) : "" } : {}) }));
        }}
        todayIso={todayIso}
        busy={busy}
        submitLabel={phase === "saving" ? "Adding…" : submitLabel}
        alt={altLabel ? { label: altLabel, onClick: () => void submit("alt") } : undefined}
        onSubmit={() => void submit("main")}
        onCancel={onCancel}
        footer={
          <>
            {extra}
            {error ? <p className="taskedit__error">{error}</p> : null}
          </>
        }
      />
    </div>
  );
}
