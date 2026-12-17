"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { opensQuickAdd, previewQuickAdd, QUICK_ADD_MAX } from "@/lib/quick-add";
import { offerUndo, write } from "@/lib/undo";
import { characterKeyAllowed } from "@/lib/shortcuts";

/** The ⌘K menu's "Add a task" opens it without a ref. */
export const QUICK_ADD_EVENT = "dashboard:quick-add";
export const openQuickAdd = () => window.dispatchEvent(new Event(QUICK_ADD_EVENT));

interface Names {
  projects: string[];
  sections: string[];
}
/** Project and section names, for multi-word "#Side Projects" chips. Loaded once, on first open. */
let names: Names | null = null;
let loading: Promise<Names> | null = null;
function loadNames(): Promise<Names> {
  if (names) return Promise.resolve(names);
  loading ??= fetch("/api/tasks/meta")
    .then((r) => (r.ok ? r.json() : { projects: [], sections: [] }))
    .then((d: { projects?: { name: string }[]; sections?: { name: string }[] }) => {
      names = { projects: (d.projects ?? []).map((p) => p.name), sections: (d.sections ?? []).map((s) => s.name) };
      return names;
    })
    .catch(() => ({ projects: [], sections: [] }));
  return loading;
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/** Any open dialog or popover (task editor, ⌘K, a confirm): Q belongs to it, not to us. */
const dialogOpen = () => !!document.querySelector("dialog[open], [role='dialog']");

/**
 * Quick Add: press Q anywhere (or ⌘K → "Add a task") for one line in Todoist's quick-add syntax.
 * Chips preview what the words will set; Todoist parses it for real, and the toast says what it
 * saved, with Undo (deletes the task just made). Needs no AI. Off in privacy mode.
 */
export function QuickAdd() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!characterKeyAllowed(e)) return;
      if (!opensQuickAdd({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, repeat: e.repeat, typing: typing(e.target), dialogOpen: dialogOpen() })) return;
      e.preventDefault();
      setOpen(true);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(QUICK_ADD_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(QUICK_ADD_EVENT, onOpen);
    };
  }, []);

  return open ? <Box onClose={() => setOpen(false)} /> : null;
}

function Box({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");
  const [known, setKnown] = useState<Names | null>(names);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = previewQuickAdd(text, known ?? {});

  useEffect(() => {
    const dialog = ref.current;
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    let live = true;
    void loadNames().then((n) => live && setKnown(n));
    return () => {
      live = false;
      if (!dialog?.isConnected) opener.current?.focus();
    };
  }, []);

  const add = async () => {
    const line = text.trim();
    if (!line || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks/quick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: line }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string | null; text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Todoist didn't take that task.");
      onClose();
      router.refresh();
      const id = data.id;
      if (id) {
        // Undo takes back a task made a moment ago, so deleting it returns things as they were.
        offerUndo(data.text ?? "Task added", async () => {
          await write(`/api/tasks/${id}`, "DELETE");
          router.refresh();
        });
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className="cdialog cmdk qadd"
      aria-label="Add a task"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
    >
      <form
        className="cmdk__inner"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          className="cmdk__input"
          aria-label="Task, in Todoist's quick-add words"
          aria-describedby="qadd-chips qadd-foot"
          placeholder="Call dentist tomorrow 3pm p2 #Personal"
          value={text}
          maxLength={QUICK_ADD_MAX}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          disabled={busy}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
        <div className="qadd__row">
          <div id="qadd-chips" className="qadd__chips" aria-live="polite">
            {preview.chips.length ? (
              preview.chips.map((c, i) => (
                <span key={`${c.kind}-${i}`} className={`tcomp__chip is-set${c.tone ? ` tcomp__tone--${c.tone}` : ""}`} title={CHIP_NAME[c.kind]}>
                  <span className="tcomp__chip-main">
                    <span className="qadd__kind">{CHIP_NAME[c.kind]}</span>
                    <span className="tcomp__chip-text">{c.kind === "label" ? `@${c.text}` : c.text}</span>
                  </span>
                </span>
              ))
            ) : (
              <span className="qadd__none">{text.trim() ? "No date, priority or project yet: it goes to your Inbox." : "Dates, p1–p4, #project, /section, @label and {deadline} become chips as you type."}</span>
            )}
          </div>
          <button type="submit" className="rq__btn rq__btn--primary" disabled={busy || !text.trim()}>
            {busy ? "Adding…" : "Add task"}
          </button>
        </div>
        {error ? <p className="cdialog__error qadd__error" role="alert">{error}</p> : null}
        <p id="qadd-foot" className="cmdk__foot">
          Todoist reads the line, as in its own Quick Add · Enter to add · Esc to close
        </p>
      </form>
    </dialog>
  );
}

const CHIP_NAME: Record<string, string> = {
  date: "Date",
  priority: "Priority",
  project: "Project",
  section: "Section",
  label: "Label",
  deadline: "Deadline",
};
