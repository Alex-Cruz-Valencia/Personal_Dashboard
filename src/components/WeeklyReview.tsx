"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setClarifyOpen } from "@/lib/clarify-open";
import { loadTaskMeta } from "@/lib/task-meta";
import { revertPatch } from "@/lib/task-undo";
import type { SourceIssue } from "@/lib/source-issues";
import type { Task, WeekDay } from "@/lib/types";
import { offerUndo, write } from "@/lib/undo";
import { aheadDays, doneSummary, nextMondayIso, slippedTasks, weeklyClosing, weeklySlot, weekShapeLine, type CompletedTask } from "@/lib/weekly-review";
import { hideWeeklyPrompt } from "@/lib/weekly-review-state";
import { quickDates } from "./TaskMenu";

const STEPS = [
  { id: "done", label: "Done" },
  { id: "slipped", label: "Slipped" },
  { id: "week", label: "Week ahead" },
  { id: "inbox", label: "Inbox" },
] as const;
type Step = (typeof STEPS)[number]["id"] | "end";

/** How many finished tasks to name before "and N more". */
const DONE_SHOWN = 12;

/**
 * The weekly review (C3): four short steps that take over the task card, like the day review.
 * What got done (read-only from Todoist), what slipped (reschedule, Someday or delete, each a click
 * on the normal task routes with undo; delete keeps its confirm), next week's shape from the week
 * strip, and a link into Clarify. It suggests only: nothing here books calendar time.
 */
export function WeeklyReview({
  tasks,
  week,
  clarifyCount,
  todayIso,
  onExit,
}: {
  tasks: Task[];
  week: WeekDay[] | null;
  clarifyCount: number | null;
  todayIso: string;
  onExit: () => void;
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>("done");
  // A snapshot, like the day review: a refresh behind this mustn't reshuffle the list mid-decision.
  const [queue, setQueue] = useState(() => slippedTasks(tasks));
  const [done, setDone] = useState<{ items: CompletedTask[] | null; issue?: SourceIssue | null } | "loading">("loading");
  const [somedayId, setSomedayId] = useState("");
  const [counts, setCounts] = useState({ moved: 0, someday: 0, deleted: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [day, setDay] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/review/week")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((j: { completed: CompletedTask[] | null; issue?: SourceIssue | null }) => alive && setDone({ items: j.completed, issue: j.issue }))
      .catch(() => alive && setDone({ items: null, issue: null }));
    loadTaskMeta().then((m) => alive && setSomedayId(m.projects.find((p) => p.name.toLowerCase() === "someday")?.id ?? ""));
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current?.closest(".card")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    root.current?.focus({ preventScroll: true });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!root.current?.contains(el) || el.matches("input") || e.metaKey || e.ctrlKey) return;
      if (e.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  const tomorrowIso = quickDates(todayIso).find((d) => d.key === "tomorrow")?.date as string;
  const mondayIso = nextMondayIso(todayIso);
  const index = STEPS.findIndex((s) => s.id === step);

  const go = (next: Step) => {
    setError(null);
    setPicking(null);
    setConfirming(null);
    if (next === "end") hideWeeklyPrompt(weeklySlot(todayIso));
    setStep(next);
  };

  type Count = keyof typeof counts;
  const tally = (key: Count, by: number) => setCounts((c) => ({ ...c, [key]: c[key] + by }));

  /** Do the write, drop the task, and offer its reverse when there is one. */
  const settle = async (task: Task, key: Count, run: () => Promise<void>, text?: string, undo?: () => Promise<void>) => {
    setBusy(task.id as string);
    setError(null);
    try {
      await run();
      setQueue((q) => q.filter((t) => t.id !== task.id));
      tally(key, 1);
      setPicking(null);
      setDay("");
      setConfirming(null);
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
    setBusy(null);
  };

  const moveTo = (task: Task, date: string, label: string) =>
    settle(
      task,
      "moved",
      () => send(`/api/tasks/${task.id}`, "PATCH", { date }),
      `Moved to ${label}`,
      () => write(`/api/tasks/${task.id}`, "PATCH", revertPatch(task, { date })),
    );

  const someday = (task: Task) =>
    settle(
      task,
      "someday",
      () => send(`/api/tasks/${task.id}`, "PATCH", { projectId: somedayId, date: null }),
      "Moved to Someday",
      () => write(`/api/tasks/${task.id}`, "PATCH", { ...revertPatch(task, { projectId: somedayId }), ...revertPatch(task, { date: null }) }),
    );

  const remove = (task: Task) => settle(task, "deleted", () => send(`/api/tasks/${task.id}`, "DELETE"));

  const ahead = aheadDays(week, todayIso);
  const shape = weekShapeLine(ahead);

  return (
    <div ref={root} className="clarify review weekly" tabIndex={-1} role="region" aria-label="Weekly review">
      <div className="card__head">
        <h2 className="card__title">Weekly review</h2>
        <button type="button" className="tasks__add clarify__back" onClick={onExit}>
          Back to tasks
        </button>
      </div>

      {step !== "end" ? (
        <ol className="weekly__steps">
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <button type="button" className="weekly__step" aria-current={s.id === step ? "step" : undefined} onClick={() => go(s.id)}>
                <span className="weekly__num">{i + 1}</span>
                {s.label}
                {s.id === "slipped" && queue.length ? <span className="weekly__count">{queue.length}</span> : null}
                {s.id === "inbox" && clarifyCount ? <span className="weekly__count">{clarifyCount}</span> : null}
              </button>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="card__body">
        {step === "done" ? (
          <section className="weekly__panel" aria-label="What got done">
            <h3 className="clarify__raw">What got done</h3>
            <DoneStep state={done} />
          </section>
        ) : null}

        {step === "slipped" ? (
          <section className="weekly__panel" aria-label="What slipped">
            <h3 className="clarify__raw">What slipped</h3>
            {queue.length === 0 ? (
              <p className="clarify__from">Nothing overdue. Nothing to decide here.</p>
            ) : (
              <>
                <p className="clarify__from">Overdue, oldest first. Give each a new day, park it in Someday, or let it go.</p>
                {error ? <p className="taskedit__error">{error}</p> : null}
                <ul className="weekly__list">
                  {queue.map((t) => {
                    const id = t.id as string;
                    const locked = busy !== null;
                    return (
                      <li key={id} className="weekly__row">
                        <div className="weekly__what">
                          <span className="weekly__name">{t.name}</span>
                          <span className="clarify__from">
                            {t.meta ? `${t.meta} · ` : ""}
                            {t.overdueDays} {t.overdueDays === 1 ? "day" : "days"} late{t.isRecurring ? " · repeats" : ""}
                          </span>
                        </div>
                        <div className="review__choices">
                          <button type="button" className="rq__btn" disabled={locked} onClick={() => moveTo(t, tomorrowIso, "tomorrow")}>
                            Tomorrow
                          </button>
                          {mondayIso !== tomorrowIso ? (
                            <button type="button" className="rq__btn" disabled={locked} onClick={() => moveTo(t, mondayIso, "next Monday")}>
                              Next week
                            </button>
                          ) : null}
                          <button type="button" className="rq__btn" disabled={locked} aria-expanded={picking === id} onClick={() => setPicking((p) => (p === id ? null : id))}>
                            Pick a day
                          </button>
                          {somedayId ? (
                            <button type="button" className="rq__btn" disabled={locked} onClick={() => someday(t)}>
                              Someday
                            </button>
                          ) : null}
                          {confirming === id ? (
                            <>
                              <button type="button" className="rq__btn rq__btn--danger" disabled={locked} onClick={() => remove(t)}>
                                Delete it
                              </button>
                              <button type="button" className="rq__btn" onClick={() => setConfirming(null)}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button type="button" className="rq__btn" disabled={locked} onClick={() => setConfirming(id)}>
                              Delete
                            </button>
                          )}
                        </div>
                        {picking === id ? (
                          <div className="review__pick">
                            <input type="date" className="taskedit__text" aria-label={`New day for ${t.name}`} value={day} min={todayIso} disabled={locked} onChange={(e) => setDay(e.target.value)} />
                            <button type="button" className="rq__btn" disabled={locked || !day || day < todayIso} onClick={() => moveTo(t, day, day)}>
                              Move
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        ) : null}

        {step === "week" ? (
          <section className="weekly__panel" aria-label="The week ahead">
            <h3 className="clarify__raw">The week ahead</h3>
            {ahead.length === 0 || !shape ? (
              <p className="clarify__from">The calendar and tasks for the days ahead couldn&rsquo;t be read.</p>
            ) : (
              <>
                <p className="clarify__from">{shape} A suggestion only: nothing here books time.</p>
                <ul className="weekly__days">
                  {ahead.map((d) => (
                    <li key={d.iso} className={`weekly__day${d.heavy ? " weekly__day--heavy" : ""}`}>
                      <span className="weekly__dayname">
                        {d.name} {d.date}
                      </span>
                      <span className="weekly__bar" aria-hidden="true">
                        <span style={{ inlineSize: `${Math.min(100, ((d.bookedHours ?? 0) / 10) * 100)}%` }} />
                      </span>
                      <span className="weekly__load">
                        {d.bookedHours === null ? "no calendar" : `${Math.round(d.bookedHours * 2) / 2}h`}
                        {d.tasksDue ? ` · ${d.tasksDue} ${d.tasksDue === 1 ? "task" : "tasks"}` : ""}
                      </span>
                      {d.heavy ? <span className="weekly__heavy">Heavy</span> : null}
                    </li>
                  ))}
                </ul>
                {ahead.some((d) => d.heavy) ? <p className="clarify__note">On a heavy day, consider moving a task to a lighter one from its menu.</p> : null}
              </>
            )}
          </section>
        ) : null}

        {step === "inbox" ? (
          <section className="weekly__panel" aria-label="Inbox and Clarify">
            <h3 className="clarify__raw">Inbox</h3>
            {clarifyCount ? (
              <>
                <p className="clarify__from">
                  {clarifyCount} {clarifyCount === 1 ? "item is" : "items are"} waiting in your Inbox and to-do emails.
                </p>
                <button
                  type="button"
                  className="rq__btn rq__btn--primary weekly__go"
                  onClick={() => {
                    hideWeeklyPrompt(weeklySlot(todayIso));
                    onExit();
                    setClarifyOpen(true);
                  }}
                >
                  Open Clarify
                </button>
              </>
            ) : (
              <p className="clarify__from">{clarifyCount === 0 ? "Inbox is clear." : "The Inbox count isn't available right now."}</p>
            )}
          </section>
        ) : null}

        {step === "end" ? (
          <div className="clarify__end">
            <p className="clarify__end-big">Week closed.</p>
            {weeklyClosing(counts) ? <p className="clarify__note">{weeklyClosing(counts)}</p> : null}
            {queue.length ? <p className="clarify__note">{queue.length} slipped {queue.length === 1 ? "task is" : "tasks are"} still overdue.</p> : null}
            <button type="button" className="rq__btn rq__btn--primary" onClick={onExit}>
              Back to tasks
            </button>
          </div>
        ) : (
          <div className="clarify__others weekly__nav">
            {index > 0 ? (
              <button type="button" className="rq__btn" onClick={() => go(STEPS[index - 1].id)}>
                Back
              </button>
            ) : null}
            <button type="button" className="rq__btn rq__btn--primary" onClick={() => go(index < STEPS.length - 1 ? STEPS[index + 1].id : "end")}>
              {index < STEPS.length - 1 ? "Next" : "Finish"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DoneStep({ state }: { state: { items: CompletedTask[] | null; issue?: SourceIssue | null } | "loading" }) {
  if (state === "loading") return <p className="clarify__from">Reading this week&rsquo;s completed tasks…</p>;
  if (!state.items) return <p className="clarify__from">{state.issue ? `Couldn't read completed tasks: ${state.issue.reason}` : "Completed tasks aren't available."}</p>;
  const sum = doneSummary(state.items);
  if (!sum.count) return <p className="clarify__from">Nothing completed since Monday yet.</p>;
  const shown = state.items.slice(0, DONE_SHOWN);
  return (
    <>
      <p className="clarify__from">
        {sum.count} {sum.count === 1 ? "task" : "tasks"} finished since Monday.
      </p>
      <ul className="weekly__projects">
        {sum.projects.map((p) => (
          <li key={p.name}>
            <span className="weekly__hash" style={p.color ? { color: p.color } : undefined} aria-hidden="true">
              #
            </span>
            {p.name} <span className="weekly__n">{p.count}</span>
          </li>
        ))}
      </ul>
      <ul className="weekly__done">
        {shown.map((t) => (
          <li key={t.id}>{t.name}</li>
        ))}
      </ul>
      {sum.count > shown.length ? <p className="clarify__note">and {sum.count - shown.length} more</p> : null}
    </>
  );
}

async function send(url: string, method: "PATCH" | "DELETE", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "That didn't go through. Try again.");
}
