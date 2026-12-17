"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { NO_HIGHLIGHTS, resolveHighlight, type Choice, type Highlight, type Highlights } from "@/lib/highlight";
import { pickNextUp, type Gap } from "@/lib/mcp/focus";
import type { Task } from "@/lib/types";
import { offerUndo } from "@/lib/undo";

/**
 * The day's one thing on the page: who picked what (`HighlightProvider`), the pin above the task
 * list (`HighlightPin`), the rule-based "Next up" with its reason when nothing is picked (`NextUpPin`,
 * shown by the prompt slot), and the
 * pick at the end of the Day review (`HighlightPick`). Every change saves for all devices through
 * `POST /api/highlight` and offers Undo. Nothing is booked on the calendar or written to Todoist.
 */

interface HighlightState {
  todayIso: string;
  highlights: Highlights;
  /** Todoist is live and privacy mode is off: picks can be made. */
  enabled: boolean;
}

const Ctx = createContext<HighlightState>({ todayIso: "", highlights: NO_HIGHLIGHTS, enabled: false });

export function HighlightProvider({ value, children }: { value: HighlightState; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useHighlight = () => useContext(Ctx);

async function post(body: unknown): Promise<void> {
  const res = await fetch("/api/highlight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't save that. Try again.");
}

const bodyFor = (date: string, h: Highlight | null) => (h ? { date, taskId: h.taskId, name: h.name } : { date, clear: true });

/** Save (or clear, with null) the pick for `date`, then offer to put back what was there. */
export async function saveHighlight(date: string, next: Highlight | null, previous: Highlight | null, text: string, after?: () => void): Promise<void> {
  await post(bodyFor(date, next));
  after?.();
  offerUndo(text, async () => {
    await post(bodyFor(date, previous));
    after?.();
  });
}

/**
 * Above the task list: today's one thing, once picked. A click opens the task's menu, where it can
 * be changed or cleared. With none picked, the prompt slot may suggest one instead (`NextUpPin`).
 */
export function HighlightPin({ tasks, onOpen }: { tasks: Task[]; onOpen: (task: Task, el: HTMLElement) => void }) {
  const router = useRouter();
  const { todayIso, highlights, enabled } = useHighlight();
  const [error, setError] = useState<string | null>(null);
  const picked = resolveHighlight(highlights.today, tasks);
  if (!picked) return null;

  const { highlight, task } = picked;
  const clear = () => {
    setError(null);
    saveHighlight(todayIso, null, highlights.today, "Cleared today's one thing", () => router.refresh()).catch((e: Error) => setError(e.message));
  };
  return (
    <div className="hl hl--picked">
      <span className="hl__eyebrow">Today&rsquo;s one thing</span>
      {task ? (
        <button type="button" className="hl__name" onClick={(e) => onOpen(task, e.currentTarget)} aria-haspopup="menu">
          {highlight.name}
        </button>
      ) : (
        <>
          <span className="hl__name hl__name--off">{highlight.name}</span>
          <span className="hl__why">Not on today&rsquo;s list: done or moved</span>
          {enabled ? (
            <button type="button" className="tasks__add hl__clear" onClick={clear}>
              Clear
            </button>
          ) : null}
        </>
      )}
      {error ? <p className="tasks__error">{error}</p> : null}
    </div>
  );
}

/**
 * With no one thing picked: the rule-based "Next up" (`pickNextUp`, worked out by
 * `useNextUp`) and why. A click opens the task's menu, where it can be made today's one thing.
 */
export function NextUpPin({ next, onOpen }: { next: { task: Task; reason: string }; onOpen: (task: Task, el: HTMLElement) => void }) {
  return (
    <div className="hl">
      <span className="hl__eyebrow">Next up</span>
      <button type="button" className="hl__name" onClick={(e) => onOpen(next.task, e.currentTarget)} aria-haspopup="menu">
        {next.task.name}
      </button>
      <span className="hl__why">{next.reason}</span>
    </div>
  );
}

/**
 * The "Next up" suggestion, or null: only while nothing is picked for today and before wind-down
 * (after it nothing points at work, like the day note). `gap` is the next free stretch on today's
 * calendar, or null when the calendar isn't live.
 */
export function useNextUp({ tasks, nowHour, windDown, gap, use24 }: { tasks: Task[]; nowHour: number; windDown: number; gap: Gap | null; use24: boolean }): { task: Task; reason: string } | null {
  const { todayIso, highlights } = useHighlight();
  if (resolveHighlight(highlights.today, tasks) || nowHour >= windDown) return null;
  return pickNextUp(tasks, todayIso, nowHour, gap, use24);
}

/** The question at the end of the Day review: pick one task as the day's one thing, or leave it. */
export function HighlightPick({ mode, date, choices }: { mode: "morning" | "night"; date: string; choices: Choice[] }) {
  const router = useRouter();
  const { highlights, enabled } = useHighlight();
  const stored = mode === "night" ? highlights.tomorrow : highlights.today;
  const [current, setCurrent] = useState<Highlight | null>(stored);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = mode === "night" ? "Tomorrow" : "Today";

  if (!enabled || (!choices.length && !current)) return null;

  const pick = async (next: Highlight | null) => {
    setBusy(true);
    setError(null);
    const before = current;
    try {
      await saveHighlight(date, next, before, next ? `${day}'s one thing set` : `${day}'s one thing cleared`, () => router.refresh());
      setCurrent(next);
      setChanging(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="hl-pick" role="group" aria-label={`${day}'s one thing`}>
      {current && !changing ? (
        <p className="clarify__note">
          {day}&rsquo;s one thing: <b>{current.name}</b>{" "}
          <button type="button" className="tasks__add" disabled={busy} onClick={() => setChanging(true)}>
            Change
          </button>
        </p>
      ) : (
        <>
          <p className="hl-pick__q">What&rsquo;s {mode === "night" ? "tomorrow" : "today"}&rsquo;s one thing?</p>
          <div className="hl-pick__choices">
            {choices.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`rq__btn${current?.taskId === c.id ? " rq__btn--primary" : ""}`}
                disabled={busy}
                onClick={() => pick({ taskId: c.id, name: c.name })}
              >
                {c.name}
              </button>
            ))}
            {current ? (
              <button type="button" className="rq__btn" disabled={busy} onClick={() => pick(null)}>
                None
              </button>
            ) : null}
          </div>
        </>
      )}
      {error ? <p className="taskedit__error">{error}</p> : null}
    </div>
  );
}
