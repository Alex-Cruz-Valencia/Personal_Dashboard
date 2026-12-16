"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { closesDay } from "@/lib/day-closed";
import { closeDay } from "@/lib/day-closed-state";
import { closingLine, firstUp, loadLine, tomorrowLoad, type ReviewMode } from "@/lib/day-review";
import { isStuck, movedLabel, somedayChange, somedayTarget, splitStuck, STUCK_AT, type SomedayTarget } from "@/lib/deferrals";
import { formatHour } from "@/lib/format";
import { doneTodayShown, todayInReviewLine, type DoneTask } from "@/lib/done-today";
import { loadTaskMeta } from "@/lib/task-meta";
import { addSubtasks } from "@/lib/task-steps";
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
 *
 * A task moved three times or more ("stuck", `lib/deferrals.ts`) leads with a real decision
 * instead of another move: break it down, write the first step, park it for someday, or delete it.
 * At night, tomorrow's load sits above the choices, and finishing the review closes the day.
 */
export function DayReview({
  tasks,
  allTasks,
  mode,
  todayIso,
  nowHour,
  tomorrow,
  use24,
  ai,
  closeAs,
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
  /** The AI model is set up, so "Break it down" can suggest subtasks. */
  ai: boolean;
  /** The day finishing this night review closes (`closedDayFor`). */
  closeAs: string;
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
  const [someday, setSomeday] = useState<SomedayTarget>({ kind: "none" });
  /** Tasks this review put on tomorrow, for the load line. */
  const [movedTonight, setMovedTonight] = useState<string[]>([]);
  /** Stuck tasks that got a plan here (subtasks or a first step): the usual choices come back. */
  const [planned, setPlanned] = useState<ReadonlyMap<string, string>>(new Map());
  const [steps, setSteps] = useState<null | "first" | "breakdown">(null);
  const closedOnce = useRef(false);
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
    loadTaskMeta().then((m) => alive && setSomeday(somedayTarget(m.projects, m.labels)));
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
    setSteps(null);
    setError(null);
  };

  // Everything decided at night: the day is put away until morning (Reopen brings it back).
  const finished = !current && closesDay(mode, queue.length);
  useEffect(() => {
    if (finished && !closedOnce.current) {
      closedOnce.current = true;
      closeDay(closeAs);
    }
  }, [finished, closeAs]);

  const tonight = (ids: string[], on: boolean) =>
    setMovedTonight((m) => (on ? [...new Set([...m, ...ids])] : m.filter((id) => !ids.includes(id))));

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
        if (date === tomorrowIso) tonight([task.id as string], true);
        track([task], date);
      },
      `Moved to ${label}`,
      async () => {
        await write(`/api/tasks/${task.id}`, "PATCH", revertPatch(task, { date }));
        tonight([task.id as string], false);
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

  const park = (task: Task) => {
    const change = somedayChange(task, someday);
    return settle(
      task,
      "moved",
      async () => {
        await send(`/api/tasks/${task.id}`, "PATCH", change.patch);
        track([task], null);
      },
      change.text,
      async () => {
        await write(`/api/tasks/${task.id}`, "PATCH", change.undo);
        track([task], null, true);
      },
    );
  };

  /** Subtasks (or one first step) under a stuck task; it stays here to get its day. */
  const addSteps = async (task: Task, contents: string[]) => {
    setBusy(true);
    setError(null);
    try {
      await addSubtasks(task.id as string, contents);
      const note = contents.length === 1 ? "First step added." : `${contents.length} subtasks added.`;
      setPlanned((m) => new Map(m).set(task.id as string, note));
      setSteps(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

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
      } else if (action === "someday") park(current);
      else if (action === "done") finish(current);
      else if (action === "edit" && nameRef.current) openEditor(current, nameRef.current);
      else if (action === "delete") setConfirming(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Tired-night button: everything left goes to tomorrow, and one undo brings it all back. Stuck tasks are held back. */
  const moveRest = async () => {
    const rest = splitStuck(queue).movable;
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
    tonight(moved.map((t) => t.id as string), true);
    track(moved, tomorrowIso);
    resetCard();
    if (moved.length < rest.length) setError(`Moved ${moved.length} of ${rest.length}. The rest are still here.`);
    router.refresh();
    if (moved.length) {
      offerUndo(`Moved ${moved.length} to tomorrow`, async () => {
        for (const task of moved) await write(`/api/tasks/${task.id}`, "PATCH", revertPatch(task, { date: tomorrowIso }));
        tonight(moved.map((t) => t.id as string), false);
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
  const load = mode === "night" ? tomorrowLoad(tomorrow, movedTonight) : null;
  const { movable, held } = splitStuck(queue);
  const stuck = current ? isStuck(current.deferrals) && !planned.has(current.id as string) : false;
  const plannedNote = current ? planned.get(current.id as string) : undefined;
  // A full tomorrow (the week strip's "heavy" rule) stops nudging towards it.
  const tomorrowFirst = mode === "night" && !load?.heavy && !stuck;
  const somedayHint =
    someday.kind === "project" ? "Move it to your Someday project, with no date" : someday.kind === "label" ? `Label it @${someday.name} and take off the date` : "Take off the date; it stays in its project";

  const deleteControl = current ? (
    confirming ? (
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
    )
  ) : null;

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
        {load && current ? (
          <p className={`review__load${load.heavy ? " review__load--heavy" : ""}`} aria-live="polite">
            <span className="review__load-label">Tomorrow</span> {loadLine(load)}
            {load.heavy ? <span className="review__load-heavy"> · already a full day</span> : null}
          </p>
        ) : null}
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
              {current.deferrals && isStuck(current.deferrals) ? <span className="review__moved"> · {movedLabel(current.deferrals)}</span> : null}
            </p>

            {stuck ? (
              <>
                <p className="review__stuck">Moved {current.deferrals} times so far. What does it need instead of another day?</p>
                <div className="review__choices">
                  {ai ? (
                    <button type="button" className="rq__btn rq__btn--primary" disabled={busy} aria-expanded={steps === "breakdown"} onClick={() => setSteps((s) => (s === "breakdown" ? null : "breakdown"))}>
                      Break it down
                    </button>
                  ) : null}
                  <button type="button" className={`rq__btn${ai ? "" : " rq__btn--primary"}`} disabled={busy} aria-expanded={steps === "first"} onClick={() => setSteps((s) => (s === "first" ? null : "first"))}>
                    Write the first step
                  </button>
                  <button type="button" className="rq__btn" disabled={busy} title={somedayHint} onClick={() => park(current)}>
                    Someday
                  </button>
                  {deleteControl}
                </div>
                {steps === "first" ? <FirstStep busy={busy} onAdd={(text) => addSteps(current, [text])} /> : null}
                {steps === "breakdown" ? <BreakDown key={current.id} taskId={current.id as string} busy={busy} onAdd={(items) => addSteps(current, items)} /> : null}
              </>
            ) : null}

            {plannedNote ? <p className="review__planned">{plannedNote} Now give it a day.</p> : null}

            <div className={`review__choices${stuck ? " review__choices--later" : ""}`}>
              {stuck ? <span className="review__or">Or move it:</span> : null}
              {mode === "morning" ? (
                <button type="button" className={`rq__btn${stuck ? "" : " rq__btn--primary"}`} disabled={busy} onClick={() => moveTo(current, todayIso, "today")} aria-keyshortcuts="N" title="Today (N)">
                  Today
                </button>
              ) : null}
              <button type="button" className={`rq__btn${tomorrowFirst ? " rq__btn--primary" : ""}`} disabled={busy} onClick={() => moveTo(current, tomorrowIso, "tomorrow")} aria-keyshortcuts="T" title="Tomorrow (T)">
                Tomorrow
              </button>
              {nextWeek ? (
                <button type="button" className={`rq__btn${mode === "night" && load?.heavy && !stuck ? " rq__btn--primary" : ""}`} disabled={busy} onClick={() => moveTo(current, nextWeek.date, "next week")} aria-keyshortcuts="W" title="Next week (W)">
                  Next week
                </button>
              ) : null}
              <button type="button" className="rq__btn" disabled={busy} aria-expanded={picking} onClick={() => setPicking((p) => !p)} aria-keyshortcuts="P" title="Pick a day (P)">
                Pick a day
              </button>
              {stuck ? null : (
                <button type="button" className="rq__btn" disabled={busy} title={`${somedayHint} (S)`} aria-keyshortcuts="S" onClick={() => park(current)}>
                  Someday
                </button>
              )}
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
              {stuck ? null : deleteControl}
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

            {movable.length > 1 ? (
              <button type="button" className="tasks__add review__rest" disabled={busy} onClick={moveRest}>
                {busy ? "Moving…" : `Move the remaining ${movable.length} to tomorrow`}
                {held.length ? <span className="review__held"> · keeps back {held.length} moved {STUCK_AT}× or more</span> : null}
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
            {mode === "night" && load ? <p className="clarify__note">Tomorrow: {loadLine(load)}</p> : null}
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
            {mode === "night" && queue.length ? (
              <button
                type="button"
                className="rq__btn"
                onClick={() => {
                  closeDay(closeAs);
                  onExit();
                }}
              >
                Close the day anyway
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

/** One line: the very next physical action, added as a subtask. */
function FirstStep({ busy, onAdd }: { busy: boolean; onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  const ok = text.trim().length > 0 && text.trim().length <= 500;
  return (
    <form
      className="review__pick review__step"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onAdd(text.trim());
      }}
    >
      <input
        type="text"
        className="taskedit__text"
        aria-label="The first step"
        placeholder="The very next thing to do, e.g. Open the doc and write the heading"
        value={text}
        maxLength={500}
        disabled={busy}
        autoFocus
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="rq__btn rq__btn--primary" disabled={busy || !ok}>
        Add step
      </button>
    </form>
  );
}

/** Task Assist's "Break it down", in the review: suggested subtasks, each kept or dropped, then one click adds them. */
function BreakDown({ taskId, busy, onAdd }: { taskId: string; busy: boolean; onAdd: (items: string[]) => void }) {
  const [items, setItems] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const again = () => {
    setItems(null);
    setProblem(null);
    setRound((r) => r + 1);
  };

  useEffect(() => {
    let alive = true;
    fetch(`/api/tasks/${taskId}/assist`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "breakdown" }) })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { error?: string; subtasks?: string[] };
        if (!res.ok || !Array.isArray(body.subtasks)) throw new Error(body.error || "Task Assist couldn't help with that.");
        if (!alive) return;
        setItems(body.subtasks);
        setPicked(body.subtasks.map(() => true));
      })
      .catch((e: Error) => alive && setProblem(e.message));
    return () => {
      alive = false;
    };
  }, [taskId, round]);

  const chosen = (items ?? []).filter((_, i) => picked[i]);
  return (
    <div className="review__steps" aria-live="polite">
      {problem ? (
        <p className="clarify__note">
          {problem}{" "}
          <button type="button" className="rq__btn" onClick={again}>
            Try again
          </button>
        </p>
      ) : !items ? (
        <p className="clarify__note">Thinking of steps…</p>
      ) : (
        <>
          <ul className="review__step-list">
            {items.map((st, i) => (
              <li key={st}>
                <label>
                  <input type="checkbox" checked={picked[i] ?? true} disabled={busy} onChange={(e) => setPicked((p) => p.map((v, j) => (j === i ? e.target.checked : v)))} />
                  <span>{st}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="review__choices">
            <button type="button" className="rq__btn rq__btn--primary" disabled={busy || !chosen.length} onClick={() => onAdd(chosen)}>
              Add {chosen.length} subtask{chosen.length === 1 ? "" : "s"}
            </button>
            <button type="button" className="rq__btn" disabled={busy} onClick={again}>
              Other ideas
            </button>
          </div>
          <p className="review__fine">Sends this task&apos;s title, notes and project name to your AI model.</p>
        </>
      )}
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
