"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { askResume, useResumeAsk } from "@/lib/resume-prompt";
import { MAX_RESUME_CHARS, resumeNoteOf, withResumeNote } from "@/lib/resume-note";
import type { Task } from "@/lib/types";
import { offerUndo, write } from "@/lib/undo";

/**
 * "Where did you leave it?" — one optional line at the top of the task card, after a Focus
 * session stops or from the task menu. Save writes it into the task's Todoist description (one
 * PATCH through the normal task route) and offers Undo; Skip or Esc writes nothing.
 */
export function ResumePrompt({ tasks }: { tasks: Task[] }) {
  const ask = useResumeAsk();
  // Only while the task is still on the list: a task finished during the session needs no note.
  const task = ask ? tasks.find((t) => t.id === ask.id) : undefined;
  if (!ask || !task) return null;
  return <ResumeForm key={ask.id} task={task} />;
}

function ResumeForm({ task }: { task: Task }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const had = resumeNoteOf(task.description);
  const [text, setText] = useState(had ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const skip = () => askResume(null);

  const save = async () => {
    const before = task.description ?? "";
    const after = withResumeNote(before, text);
    if (after === before) return skip();
    setBusy(true);
    setError(null);
    try {
      await write(`/api/tasks/${task.id}`, "PATCH", { description: after });
      askResume(null);
      router.refresh();
      offerUndo(text.trim() ? "Note saved" : "Note removed", async () => {
        await write(`/api/tasks/${task.id}`, "PATCH", { description: before });
        router.refresh();
      });
    } catch {
      setError("Couldn't save the note. Try again.");
    }
    setBusy(false);
  };

  return (
    <form
      className="resume"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          skip();
        }
      }}
    >
      <label className="resume__label" htmlFor="resume-note">
        Where did you leave <strong>{task.name}</strong>?
      </label>
      <div className="resume__row">
        <input
          id="resume-note"
          ref={input}
          className="taskedit__text resume__input"
          placeholder="next: email Sam the draft"
          maxLength={MAX_RESUME_CHARS}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="rq__btn rq__btn--primary" disabled={busy || (!text.trim() && !had)}>
          {had && !text.trim() ? "Remove" : "Save"}
        </button>
        <button type="button" className="rq__btn" onClick={skip} disabled={busy}>
          Skip
        </button>
      </div>
      {error ? <p className="taskedit__error">{error}</p> : null}
    </form>
  );
}
