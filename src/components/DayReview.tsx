"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { closingLine, firstUp, type ReviewMode } from "@/lib/day-review";
import { formatHour } from "@/lib/format";
import { doneTodayShown, todayInReviewLine, type DoneTask } from "@/lib/done-today";
import { loadTaskMeta } from "@/lib/task-meta";
import { revertPatch, uncompleteRequest } from "@/lib/task-undo";
import type { Task, WeekDay } from "@/lib/types";
import { offerUndo, write } from "@/lib/undo";
import { hintLine, plainKey, reviewKeyAction } from "@/lib/shortcuts";
import { useTaskDetail } from "./TaskDetail";
import { quickDates } from "./TaskMenu";
import { HighlightPick } from "./Highlight";
import { highlightChoices, nextDay } from "@/lib/highlight";

/**
 * The day review: go through tasks one at a time and give each a real next step. In the morning
 * that's what went overdue; from wind down it's whatever is still open, so tomorrow starts planned.
 * It takes over the task card, like Clarify. Each choice writes at once and can be undone.
 */
export function DayReview({
  tasks,
  allTasks,
  mode,
  todayIso,
  nowHour,
  tomorrow,
  use24,
  doneToday = null,
  onExit,
}: {
  tasks: Task[];
  /** Every task due today, for the morning's "today's one thing". */
  allTasks: Task[];
  mode: ReviewMode;
  todayIso: string;
  nowHour: number;
  tomorrow: WeekDay | null;
  use24: boolean;
  /** Finished today; the night review opens with it ("Today in review"). Null when unread. */
  doneToday?: DoneTask[] | null;
  onExit: () => void;
}) {
  const router = useRouter();
  const { open: openEditor } = useTaskDetail();
  const root = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  // A snapshot: the page refreshing behind this mustn't reshuffle the list mid-decision.
  const [queue, setQueue] = useState(tasks);
  const [counts, setCounts] = useState({ finished: 0, moved: 0, removed: 0 });
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [somedayId, setSomedayId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [day, setDay] = useState("");
  const [confirming, setConfirming] = useState(false);
  // For the one-thing pick at the end: what went to tomorrow, and what left today's list.
  const [toTomorrow, setToTomorrow] = useState<Task[]>([]);
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  const track = (list: Task[], date: string | null, back = false) => {
    const ids = new Set(list.map((t) => t.id));
    setHandled((h) => {
      const n = new Set(h);
      list.forEach((t) => (back ? n.delete(t.id as string) : n.add(t.id as string)));
      return n;
    });
    if (date !== null && date === nextDay(todayIso)) setToTomorrow((m) => (back ? m.filter((t) => !ids.has(t.id)) : [...m, ...list]));
  };

  useEffect(() => {
    let alive = true;
    loadTaskMeta().then((m) => alive && setSomedayId(m.projects.find((p) => p.name.toLowerCase() === "someday")?.id ?? ""));
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current?.closest(".card")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    root.current?.focus({ preventScroll: true });
    return () => {
      alive = false;
    };
  }, []);

  const waiting = queue.filter((t) => !skipped.has(t.id as string));
  const current = waiting[0] ?? null;
  const dates = quickDates(todayIso);
  const tomorrowIso = dates.find((d) => d.key === "tomorrow")?.date as string;
  const nextWeek = dates.find((d) => d.key === "nextweek");

  const resetCard = () => {
    setPicking(false);
    setDay("");
    setConfirming(false);
    setError(null);
  };

  type Count = keyof typeof counts;
  const tally = (key: Count, by: number) => setCounts((c) => ({ ...c, [key]: c[key] + by }));

  /** Do the write, drop the task from the queue, and offer its reverse. */
  const settle = async (task: Task, key: Count, run: () => Promise<void>, text?: string, undo?: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      setQueue((q) => q.filter((t) => t.id !== task.id));
      tally(key, 1);
      resetCard();
      router.refresh();
      if (text && undo) {
        offerUndo(text, async () => {
          await undo();
          setQueue((q) => [task, ...q]);
          tally(key, -1);
        });
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const moveTo = (task: Task, date: string, label: string) =>
    settle(
      task,
      "moved",
      async () => {
        await send(`/api/tasks/${task.id}`, "PATCH", { date });
        track([task], date);
      },
      `Moved to ${label}`,
      async () => {
        await write(`/api/tasks/${task.id}`, "PATCH", revertPatch(task, { date }));
        track([task], date, true);
      },
    );

  const finish = (task: Task) => {
    const back = uncompleteRequest(task);
    return settle(
      task,
      "finished",
      async () => {
        await send(`/api/tasks/${task.id}/complete`, "POST");
        track([task], null);
      },
      "Task completed",
      async () => {
        await write(back.path, back.method, back.body);
        track([task], null, true);
      },
    );
  };

  const someday = (task: Task) =>
    settle(
      task,
      "moved",
      async () => {
        await send(`/api/tasks/${task.id}`, "PATCH", { projectId: somedayId, date: null });
        track([task], null);
      },
      "Moved to Someday",
      () => write(`/api/tasks/${task.id}`, "PATCH", { ...revertPatch(task, { projectId: somedayId }), ...revertPatch(task, { date: null }) }),
    );

  const skip = (task: Task) => {
    resetCard();
    setSkipped((s) => new Set(s).add(task.id as string));
  };
  /** K: the last task skipped comes back to the front. */
  const unskip = () => {
    const last = queue.filter((t) => skipped.has(t.id as string)).at(-1);
    if (!last) return;
    resetCard();
    setSkipped((s) => {
      const next = new Set(s);
      next.delete(last.id as string);
      return next;
    });
    setQueue((q) => [last, ...q.filter((t) => t.id !== last.id)]);
  };

  // Keys carry on after the button that had focus is gone (a cleared confirm, the next task).
  const currentId = current?.id;
  useEffect(() => {
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [currentId, confirming, picking]);

  // One key per choice (lib/shortcuts.ts), only while focus is in the review and not in a field.
  // Re-registered each render so it always acts on the task on screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!root.current?.contains(el)) return;
      const key = plainKey(e, el);
      const action = key ? reviewKeyAction(key, mode) : null;
      if (!action) return;
      if (action === "exit") return onExit();
      // With no task on screen (the end, with its one-thing pick), only K and Esc mean anything here.
      if (action !== "back" && (!current || busy)) return;
      e.preventDefault(); // the calendar's page-wide J (Join) checks this
      if (action === "back") return unskip();
      if (!current) return;
      if (action === "next") skip(current);
      else if (action === "today") moveTo(current, todayIso, "today");
      else if (action === "tomorrow") moveTo(current, tomorrowIso, "tomorrow");
      else if (action === "nextweek" && nextWeek) moveTo(current, nextWeek.date, "next week");
      else if (action === "pick") {
        setPicking(true);
        window.setTimeout(() => pickRef.current?.focus(), 0);
      } else if (action === "someday" && somedayId) someday(current);
      else if (action === "done") finish(current);
      else if (action === "edit" && nameRef.current) openEditor(current, nameRef.current);
      else if (action === "delete") setConfirming(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Tired-night button: everything left goes to tomorrow, and one undo brings it all back. */
  const moveRest = async () => {
    const rest = queue;
    setBusy(true);
    setError(null);
    const moved: Task[] = [];
    for (const task of rest) {
      try {
        await send(`/api/tasks/${task.id}`, "PATCH", { date: tomorrowIso });
        moved.push(task);
      } catch {
        break; // the rest stay in the queue, so nothing is lost or moved twice
      }
    }
    const ids = new Set(moved.map((t) => t.id));
    setQueue((q) => q.filter((t) => !ids.has(t.id)));
    tally("moved", moved.length);
    track(moved, tomorrowIso);
    resetCard();
    if (moved.length < rest.length) setError(`Moved ${moved.length} of ${rest.length}. The rest are still here.`);
    router.refresh();
    if (moved.length) {
      offerUndo(`Moved ${moved.length} to tomorrow`, async () => {
        for (const task of moved) await write(`/api/tasks/${task.id}`, "PATCH", revertPatch(task, { date: tomorrowIso }));
        setQueue((q) => [...moved, ...q]);
        tally("moved", -moved.length);
        track(moved, tomorrowIso, true);
      });
    }
    setBusy(false);
  };

  const first = firstUp(tomorrow);
  // The night review starts from what got done, before what's left; it steps aside after the first choice.
  const started = counts.finished + counts.moved + counts.removed > 0 || skipped.size > 0;
  const review = mode === "night" && doneToday && !started ? doneTodayShown(doneToday) : null;
  const closing = closingLine(counts.finished, counts.moved, counts.removed);
  const title = mode === "night" ? "Close the day" : "Overdue";

  return (
    <div ref={root} className="clarify review" tabIndex={-1} role="region" aria-label={title} data-keyscope="review">
      <div className="card__head">
        <h2 className="card__title">{title}</h2>
        <div className="card__count">{waiting.length} left</div>
        <button type="button" className="tasks__add clarify__back" onClick={onExit}>
          Back to tasks
        </button>
      </div>

      <div className="card__body">
        {review ? (
          <section className="review__today" aria-label="Today in review">
            <h3 className="review__today-title">Today in review</h3>
            <p className="clarify__note">{todayInReviewLine(doneToday?.length ?? 0)}</p>
            {review.shown.length ? (
              <ul className="review__today-list">
                {review.shown.map((d) => (
                  <li key={d.id}>
                    <span className="tasks__donename">{d.name}</span>
                    <span className="tasks__donewhen">{formatHour(d.at, use24)}</span>
                  </li>
                ))}
                {review.more ? <li className="review__today-more">and {review.more} more</li> : null}
              </ul>
            ) : null}
          </section>
        ) : null}
        {current ? (
          <article className="review__card">
            <h3 ref={nameRef} className="clarify__raw">{current.name}</h3>
            <p className="clarify__from">
              {current.meta}
              {current.overdueDays ? ` · ${current.overdueDays} ${current.overdueDays === 1 ? "day" : "days"} late` : ""}
              {current.isRecurring ? " · repeats" : ""}
            </p>

            <div className="review__choices">
              {mode === "morning" ? (
                <button type="button" className="rq__btn rq__btn--primary" disabled={busy} onClick={() => moveTo(current, todayIso, "today")} aria-keyshortcuts="N" title="Today (N)">
                  Today
                </button>
              ) : null}
              <button type="button" className={`rq__btn${mode === "night" ? " rq__btn--primary" : ""}`} disabled={busy} onClick={() => moveTo(current, tomorrowIso, "tomorrow")} aria-keyshortcuts="T" title="Tomorrow (T)">
                Tomorrow
              </button>
              {nextWeek ? (
                <button type="button" className="rq__btn" disabled={busy} onClick={() => moveTo(current, nextWeek.date, "next week")} aria-keyshortcuts="W" title="Next week (W)">
                  Next week
                </button>
              ) : null}
              <button type="button" className="rq__btn" disabled={busy} aria-expanded={picking} onClick={() => setPicking((p) => !p)} aria-keyshortcuts="P" title="Pick a day (P)">
                Pick a day
              </button>
              {somedayId ? (
                <button type="button" className="rq__btn" disabled={busy} onClick={() => someday(current)} aria-keyshortcuts="S" title="Someday (S)">
                  Someday
                </button>
              ) : null}
            </div>

            {picking ? (
              <div className="review__pick">
                <input ref={pickRef} type="date" className="taskedit__text" aria-label="Move to this day" value={day} min={todayIso} disabled={busy} onChange={(e) => setDay(e.target.value)} />
                <button type="button" className="rq__btn" disabled={busy || !day || day < todayIso} onClick={() => moveTo(current, day, day)}>
                  Move
                </button>
              </div>
            ) : null}

            {error ? <p className="taskedit__error">{error}</p> : null}

            <div className="clarify__others">
              <button type="button" className="rq__btn" disabled={busy} onClick={() => finish(current)} aria-keyshortcuts="D" title="Done (D)">
                Done
              </button>
              {confirming ? (
                <>
                  <button type="button" className="rq__btn rq__btn--danger" disabled={busy} onClick={() => settle(current, "removed", () => send(`/api/tasks/${current.id}`, "DELETE"))}>
                    Delete it
                  </button>
                  <button type="button" className="rq__btn" autoFocus onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="rq__btn" disabled={busy} onClick={() => setConfirming(true)} aria-keyshortcuts="X" title="Delete, after you confirm (X)">
                  Delete
                </button>
              )}
              <button
                type="button"
                className="rq__btn clarify__skip"
                disabled={busy}
                aria-keyshortcuts="J"
                title="Skip for now (J; K brings it back)"
                onClick={() => skip(current)}
              >
                Skip
              </button>
            </div>

            <p className="clarify__keys review__keys" aria-hidden="true">
              {hintLine("review")}
            </p>

            {queue.length > 1 ? (
              <button type="button" className="tasks__add review__rest" disabled={busy} onClick={moveRest}>
                {busy ? "Moving…" : `Move the remaining ${queue.length} to tomorrow`}
              </button>
            ) : null}
          </article>
        ) : (
          <div className="clarify__end">
            <p className="clarify__end-big">{queue.length ? `You skipped ${queue.length === 1 ? "one" : queue.length}.` : mode === "night" ? "Day closed." : "All caught up."}</p>
            {closing ? <p className="clarify__note">{closing}</p> : null}
            {mode === "night" && doneToday?.length ? <p className="clarify__note">{doneToday.length} done today in all.</p> : null}
            {mode === "night" && first ? (
              <p className="clarify__note">
                First up tomorrow: {first.name}, {formatHour(first.start, use24)}
              </p>
            ) : null}
            <HighlightPick
              mode={mode}
              date={mode === "night" ? nextDay(todayIso) : todayIso}
              choices={highlightChoices(
                mode,
                { today: allTasks.filter((t) => !handled.has(t.id as string)), movedToTomorrow: toTomorrow, tomorrow: tomorrow?.tasks ?? null },
                todayIso,
                nowHour,
              )}
            />
            {queue.length ? (
              <button type="button" className="rq__btn rq__btn--primary" onClick={() => setSkipped(new Set())}>
                Go through {queue.length === 1 ? "it" : "them"} again
              </button>
            ) : null}
            <button type="button" className="rq__btn" onClick={onExit}>
              Back to tasks
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

async function send(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "That didn't go through. Try again.");
}
