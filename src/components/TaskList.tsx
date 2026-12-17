"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { settingsHref } from "@/lib/settings-registry";
import { buildTasks, taskCountLabel } from "@/lib/format";
import { closedDayFor, isDayClosed } from "@/lib/day-closed";
import { useClosedDay } from "@/lib/day-closed-state";
import { reviewMode, reviewTasks } from "@/lib/day-review";
import { isStuck, movedLabel, somedayChange, somedayTarget, STUCK_AT } from "@/lib/deferrals";
import { setReviewOpen, useReviewOpen } from "@/lib/review-state";
import { setWeeklyOpen, useWeeklyOpen } from "@/lib/weekly-review-state";
import { formatHour } from "@/lib/format";
import { blockedTasks } from "@/lib/plan";
import { setDraggedTask } from "@/lib/task-drag";
import { revertPatch, uncompleteRequest } from "@/lib/task-undo";
import { OVERDUE_OPEN_KEY, planRescheduleAll, readOverdueOpen, rescheduleLabel, rescheduleText, splitOverdue, storedOverdueOpen } from "@/lib/overdue-group";
import { moveTasks, unmoveTasks } from "@/lib/task-batch";
import { loadTaskMeta, type TaskMeta } from "@/lib/task-meta";
import { offerUndo, write } from "@/lib/undo";
import { use24Hour, type ShownSettings, type Theme } from "@/lib/settings";
import type { DeadlineRisk } from "@/lib/deadline-risk";
import type { AgendaEvent, SliceSource, Task, Weather, WeekDay } from "@/lib/types";
import { NewTaskForm } from "./NewTaskForm";
import { quickDates } from "./TaskMenu";
import { Popover } from "./Popover";
import { RambleButton } from "./Ramble";
import { StaleTag } from "./StaleTag";
import { useTaskDetail } from "./TaskDetail";
import { setClarifyOpen } from "@/lib/clarify-open";
import { DayClosed } from "./DayClosed";
import { DayReview } from "./DayReview";
import { WeeklyReview } from "./WeeklyReview";
import { HighlightPin } from "./Highlight";
import { freeSpans } from "@/lib/attention";
import { SourceMark } from "./SourceMark";
import { usePrivacy } from "./Privacy";
import { ResumePrompt } from "./ResumePrompt";
import { resumeNoteOf } from "@/lib/resume-note";
import { doneTodayLabel, type DoneTask } from "@/lib/done-today";
import { capacityLine } from "@/lib/capacity";

interface TaskListProps {
  /** Extra controls in the header (PROTOTYPE: the overdue chip). */
  headExtra?: ReactNode;
  tasks: Task[];
  settings: ShownSettings;
  source: SliceSource;
  /** Why the tasks couldn't load, shown in place of the list. */
  error?: string | null;
  /** The read failed, and these are the rows from its last good read at this time (epoch ms). */
  asOf?: number | null;
  timezone?: string;
  /** The AI model is set up, so Ramble (talk → tasks) is offered. */
  ai?: boolean;
  /** What's waiting in Clarify; null hides it (nothing connected). */
  clarifyCount?: number | null;
  /** The dashboard's day, for the task menu's date shortcuts. */
  todayIso: string;
  /** For the day review's mode, and what its end says about tomorrow. */
  nowHour: number;
  tomorrow: WeekDay | null;
  /** Tomorrow's forecast, for the closed day's glance. */
  forecast?: Weather["tomorrow"];
  /** The week strip's days, for the weekly review's "Next week". */
  week?: WeekDay[] | null;
  /** Today's events, to show which tasks are already blocked on the calendar. */
  agenda: AgendaEvent[];
  /** The calendar is live, so a task can be dragged onto it. */
  canPlan: boolean;
  /** What was finished today (Todoist), for the faint "N done today"; null when not read. */
  doneToday?: DoneTask[] | null;
  /** Deadlines at risk (`deadlineRisk`): their rows get a quiet "at risk" with the reason. */
  risks?: DeadlineRisk[];
  /** Today's calendar is live, so the footer can say how the day's free time compares with the tasks. */
  calendarLive?: boolean;
}

export function TaskList({ headExtra = null, tasks, error: loadError = null, asOf = null, timezone, settings, source, ai = false, clarifyCount = null, todayIso, nowHour, tomorrow, forecast, week = null, agenda, canPlan, doneToday = null, risks = [], calendarLive = false }: TaskListProps) {
  const router = useRouter();
  const { openMenu, isSelected } = useTaskDetail();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const reviewing = useReviewOpen();
  const weekly = useWeeklyOpen();
  const privacy = usePrivacy();
  const closedOn = useClosedDay();
  const [showDone, setShowDone] = useState(false);
  const doneLabel = doneTodayLabel(doneToday?.length ?? 0);

  // Sample tasks keep their reference labels ("EOD"); live ones follow ⚙ Time.
  const use24 = use24Hour(settings); // a plain function, but named like a hook: call it unconditionally
  // A failed read with no last good copy shows the error; with one, its rows, read-only.
  const stale = source === "mock" && Boolean(asOf);
  const failed = source === "mock" && !stale;
  const rows = buildTasks(tasks, settings.density, source === "live" ? use24 : undefined);
  const taskIds = new Set(tasks.map((t) => t.id));
  const doneVisible = new Set([...done].filter((id) => taskIds.has(id)));
  const blocked = blockedTasks(agenda);
  const riskOf = new Map(risks.flatMap((r) => (r.task.id ? [[r.task.id, r] as const] : [])));
  // Late tasks get their own group above today's, oldest first (Todoist's Today view does the same).
  const { overdue: lateRows, today: todayRows } = splitOverdue(rows);
  const [lateOpen, setLateOpen] = useState(true);
  // Free time before wind-down beside today's tasks: informs only, and only from live reads.
  const capacity = source === "live" && calendarLive
    ? capacityLine(agenda, tasks.filter((t) => !(t.id && done.has(t.id))), nowHour, settings.windDown)
    : null;
  const capacityNote = capacity ? <p className="tasks__capacity" title={capacity.title}>{capacity.text}</p> : null;
  const [moving, setMoving] = useState(false);

  // Restore the group's open state after hydration (localStorage doesn't exist on the server).
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(OVERDUE_OPEN_KEY);
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLateOpen(readOverdueOpen(raw));
  }, []);

  const toggleLate = () => {
    const next = !lateOpen;
    setLateOpen(next);
    try {
      localStorage.setItem(OVERDUE_OPEN_KEY, storedOverdueOpen(next));
    } catch {}
  };

  const lateTasks = tasks.filter((t) => (t.overdueDays ?? 0) > 0);
  const lateHeld = new Set(planRescheduleAll(lateTasks, todayIso).held.map((t) => t.id));
  const lateMovableCount = lateTasks.filter((t) => t.id && !lateHeld.has(t.id)).length;
  const [choosingDay, setChoosingDay] = useState(false);

  /**
   * One click moves every late task to a day (time and repeat kept) in one Todoist batch, and one
   * undo sends the same batch back. Tasks moved 3+ times are held back under "Decide these".
   */
  const rescheduleAll = async (date: string, day: string) => {
    const { moves, held } = planRescheduleAll(lateTasks, date);
    setChoosingDay(false);
    if (!moves.length) return;
    setMoving(true);
    setError(null);
    const { moved, failed } = await moveTasks(moves);
    const { toast, error: partial } = rescheduleText(moved.length, moves.length, held.length, day);
    if (failed.length) setError(moved.length ? partial : "Couldn't reschedule those tasks — try again.");
    setMoving(false);
    router.refresh();
    if (moved.length) {
      offerUndo(toast, async () => {
        await unmoveTasks(moved);
        router.refresh();
      });
    }
  };

  /** A held-back task's own choices, each one write with its undo, like the task menu's. */
  const decide = async (task: Task, how: "someday" | "today") => {
    const id = task.id as string;
    setBusy((s) => new Set(s).add(id));
    setError(null);
    try {
      if (how === "today") {
        await write(`/api/tasks/${id}`, "PATCH", { date: todayIso });
        const back = revertPatch(task, { date: todayIso });
        if (back) offerUndo("Moved to today", () => write(`/api/tasks/${id}`, "PATCH", back).then(() => router.refresh()));
      } else {
        const m = await loadTaskMeta().catch(() => ({ projects: [], labels: [] }) as TaskMeta);
        const change = somedayChange(task, somedayTarget(m.projects, m.labels));
        await write(`/api/tasks/${id}`, "PATCH", change.patch);
        offerUndo(change.text, () => write(`/api/tasks/${id}`, "PATCH", change.undo).then(() => router.refresh()));
      }
      router.refresh();
    } catch {
      setError("Couldn't change that task — try again.");
    } finally {
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  };

  const undone = (id: string) =>
    setDone((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  const mark = (id: string) => {
    setError(null);
    setBusy((s) => new Set(s).add(id));
    setDone((s) => new Set(s).add(id));
    fetch(`/api/tasks/${id}/complete`, { method: "POST" })
      .then((res) => {
        if (!res.ok) throw new Error();
        router.refresh();
        const task = tasks.find((t) => t.id === id);
        if (!task) return;
        const back = uncompleteRequest(task);
        offerUndo("Task completed", async () => {
          await write(back.path, back.method, back.body);
          undone(id);
        });
      })
      .catch(() => {
        undone(id);
        setError("Couldn't complete that task — try again.");
      })
      .finally(() => {
        setBusy((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      });
  };

  if (weekly && !privacy && source === "live") {
    return (
      <section className="card column--tasks">
        <WeeklyReview tasks={tasks} week={week} clarifyCount={clarifyCount} todayIso={todayIso} onExit={() => setWeeklyOpen(false)} />
      </section>
    );
  }

  const row = (t: (typeof rows)[number], i: number, extra?: ReactNode) => {
    const id = t.id ?? "";
    const isDone = id ? doneVisible.has(id) : false;
    const isBusy = id ? busy.has(id) : false;
    const canCheck = Boolean(id) && !isBusy && !isDone;
    const task = tasks.find((x) => x.id === id);
    const block = blocked.get(id);
    const risk = riskOf.get(id);
    const resume = resumeNoteOf(task?.description);
    return (
      <li
        key={id || `task${i}`}
        className={`${t.cls}${isDone ? " task--done" : ""}${
          task && isSelected(task) ? " task--selected" : ""
        }`}
        draggable={canPlan && Boolean(task) && !isDone}
        onDragStart={(e) => {
          if (!task) return;
          setDraggedTask(task);
          e.dataTransfer.effectAllowed = "copy";
          e.dataTransfer.setData("text/plain", task.name);
        }}
        onDragEnd={() => setDraggedTask(null)}
        onContextMenu={(e) => {
          // Right-click anywhere on the row: Todoist's task menu, at the pointer.
          const body = e.currentTarget.querySelector<HTMLElement>(".task__body");
          if (!task || !body) return;
          e.preventDefault();
          openMenu(task, e.clientX, e.clientY, body);
        }}
      >
        <i
          className="task__check"
          role="checkbox"
          aria-checked={isDone}
          aria-label={`Mark "${t.name}" done`}
          tabIndex={canCheck ? 0 : -1}
          onClick={() => canCheck && mark(id)}
          onKeyDown={(e) => {
            if (canCheck && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              mark(id);
            }
          }}
        />
        <div
          className="task__body"
          role={task && !privacy ? "button" : undefined}
          tabIndex={task && !privacy ? 0 : -1}
          title={task && !privacy ? (canPlan ? "Click for the menu, or drag onto the calendar" : "Task menu") : undefined}
          aria-haspopup={task && !privacy ? "menu" : undefined}
          // A click opens the same Todoist menu as a right-click; its Edit opens the full editor.
          onClick={(e) => task && openMenu(task, e.clientX, e.clientY, e.currentTarget)}
          onKeyDown={(e) => {
            if (task && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              openMenu(task, r.left + 12, r.bottom, e.currentTarget);
            }
          }}
        >
          <div className="task__name">{t.name}</div>
          {resume ? (
            <div className="task__resume">
              <span aria-hidden>↪</span> {resume}
            </div>
          ) : null}
          <div className="task__meta">
            {t.dueShown ? <span className="task__when">{t.dueShown}</span> : null}
            {block ? <span className="task__block">{formatHour(block.start, use24)} on calendar</span> : null}
            {task && isStuck(task.deferrals) ? (
              <span className="task__moved" title="Moved to a later day this many times from the dashboard">
                {movedLabel(task.deferrals as number)}
              </span>
            ) : null}
            {t.deadlineLabel ? (
              <span className="task__deadline" title="Deadline">
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                  <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="8" cy="8" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                {t.deadlineLabel}
              </span>
            ) : null}
            {risk ? (
              <span className="task__risk" title={risk.reason}>
                at risk
              </span>
            ) : null}
            {/* No project name (privacy mode) means no "#" either: a lone mark on its own line says nothing. */}
            {t.place ? (
              <span className="task__place">
                {t.place}
                <span className="task__hash" style={t.projectColor ? { color: t.projectColor } : undefined} aria-hidden>#</span>
              </span>
            ) : null}
          </div>
        </div>
        {extra}
      </li>
    );
  };

  /** "Decide these": a held-back row's three ways forward. Break down opens the task menu, which leads with them. */
  const decideActs = (task: Task | undefined) =>
    task && source === "live" && !privacy ? (
      <div className="task__decide" role="group" aria-label={`Decide: ${task.name}`}>
        <button
          type="button"
          className="tasks__late-act"
          disabled={busy.has(task.id as string)}
          title="Break it down or write the first step"
          onClick={(e) => {
            const body = e.currentTarget.closest("li")?.querySelector<HTMLElement>(".task__body");
            if (!body) return;
            const r = body.getBoundingClientRect();
            openMenu(task, r.left + 12, r.bottom, body);
          }}
        >
          Break down
        </button>
        <button type="button" className="tasks__late-act" disabled={busy.has(task.id as string)} title="A Someday project or label if you have one, else no date" onClick={() => void decide(task, "someday")}>
          Someday
        </button>
        <button type="button" className="tasks__late-act" disabled={busy.has(task.id as string)} title="Move it to today" onClick={() => void decide(task, "today")}>
          Do now
        </button>
      </div>
    ) : null;

  if (reviewing && !privacy) {
    const mode = reviewMode(nowHour, settings.windDown);
    return (
      <section className="card column--tasks">
        <DayReview
          tasks={reviewTasks(tasks, mode)}
          allTasks={tasks}
          mode={mode}
          todayIso={todayIso}
          nowHour={nowHour}
          tomorrow={tomorrow}
          use24={use24}
          ai={ai}
          doneToday={doneToday}
          closeAs={closedDayFor(todayIso, nowHour, settings.dayStart)}
          onExit={() => setReviewOpen(false)}
        />
      </section>
    );
  }

  // The night review closed the day: until morning the card is calm, with tomorrow and Reopen.
  if (source === "live" && isDayClosed(closedOn, todayIso, nowHour, settings.dayStart)) {
    return <DayClosed tomorrow={tomorrow} forecast={forecast} use24={use24} left={tasks.length} />;
  }

  return (
    <section className="card column--tasks">
      <div className="card__head">
        <h2 className="card__title">
          <SourceMark source="todoist" />
          Today&rsquo;s tasks
        </h2>
        {headExtra}
        {failed ? null : <div className="card__count">{taskCountLabel(rows, tasks.length)}</div>}
        <StaleTag source={source} asOf={asOf} timezone={timezone} use24={use24} />
      </div>
      <div className="card__body">
        {privacy || source === "mock" ? null : <ResumePrompt tasks={tasks} />}
        {failed ? (
          <p className="card__error" role="alert">
            Couldn&rsquo;t load your tasks from Todoist. {loadError ?? "See the notice above."}
          </p>
        ) : rows.length === 0 ? (
          <p className="card__empty card__empty--first">
            {tasks.length > 0
              ? `${tasks.length} lower-priority ${
                  tasks.length === 1 ? "task" : "tasks"
                } hidden by Focused view.`
              : source === "off"
                ? <ConnectTodoist />
                : "Nothing due today — enjoy the clear run."}
          </p>
        ) : null}
        {source === "live" && !privacy ? (
          <HighlightPin
            tasks={tasks}
            nowHour={nowHour}
            windDown={settings.windDown}
            gap={canPlan ? freeSpans(agenda, Math.max(nowHour, settings.dayStart), Math.min(settings.dayEnd, settings.windDown), 15)[0] ?? null : null}
            use24={use24}
            onOpen={(task, el) => {
              const r = el.getBoundingClientRect();
              openMenu(task, r.left + 12, r.bottom, el);
            }}
          />
        ) : null}
        {lateRows.length ? (
          <div className="tasks__late">
            <div className="tasks__late-head">
              <button type="button" className="tasks__late-toggle" aria-expanded={lateOpen} aria-controls="tasks-late" onClick={toggleLate}>
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className="tasks__late-caret">
                  <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Overdue <span className="tasks__late-count">{lateRows.length}</span>
              </button>
              {source === "live" && !privacy ? (
                <span className="tasks__late-acts">
                  {/* The morning review is the one-at-a-time way through the same tasks. */}
                  <button type="button" className="tasks__late-act" disabled={moving} onClick={() => setReviewOpen(true)}>
                    One by one
                  </button>
                  {lateMovableCount ? (
                    <span className="tasks__late-split">
                      <button type="button" className="tasks__late-act tasks__late-act--main" disabled={moving} onClick={() => void rescheduleAll(todayIso, "today")}>
                        {moving ? "Moving…" : rescheduleLabel(lateMovableCount, lateHeld.size)}
                      </button>
                      <button
                        type="button"
                        className="tasks__late-act tasks__late-more"
                        disabled={moving}
                        aria-expanded={choosingDay}
                        aria-controls="tasks-late-days"
                        aria-label="Reschedule to another day"
                        title="Another day"
                        onClick={() => setChoosingDay((c) => !c)}
                      >
                        ▾
                      </button>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>
            {choosingDay && lateMovableCount ? (
              <div className="tasks__late-days" id="tasks-late-days" role="group" aria-label="Reschedule to">
                {quickDates(todayIso)
                  .filter((d) => d.key !== "today")
                  .map((d) => (
                    <button key={d.key} type="button" className="tasks__late-act" disabled={moving} onClick={() => void rescheduleAll(d.date, d.label.toLowerCase())}>
                      {d.label}
                    </button>
                  ))}
                <label className="tasks__late-pick">
                  Pick a day
                  <input
                    type="date"
                    min={todayIso}
                    disabled={moving}
                    onChange={(e) => {
                      const v = e.currentTarget.value;
                      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) void rescheduleAll(v, new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }));
                    }}
                  />
                </label>
              </div>
            ) : null}
            <ul className={`tasks${stale ? " tasks--stale" : ""}`} id="tasks-late" hidden={!lateOpen} inert={stale || undefined}>
              {lateRows.filter((t) => !lateHeld.has(t.id ?? "")).map((t, i) => row(t, i))}
            </ul>
            {lateHeld.size && lateOpen ? (
              <div className="tasks__decide">
                <p className="tasks__decide-head">
                  Decide these <span className="tasks__decide-why">· moved {STUCK_AT}+ times, so Reschedule leaves them</span>
                </p>
                <ul className={`tasks${stale ? " tasks--stale" : ""}`} inert={stale || undefined}>
                  {lateRows.filter((t) => lateHeld.has(t.id ?? "")).map((t, i) => row(t, i, decideActs(tasks.find((x) => x.id === t.id))))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
        {/* Last good rows are for reading: no checking, menus or dragging until Todoist answers. */}
        <ul className={`tasks${stale ? " tasks--stale" : ""}`} inert={stale || undefined}>
          {todayRows.map((t, i) => row(t, i))}
        </ul>
        {error ? <p className="tasks__error">{error}</p> : null}
        {showDone && doneLabel && doneToday ? (
          <ul className="tasks__donelist" aria-label="Done today">
            {doneToday.map((d) => (
              <li key={d.id} className="tasks__doneitem">
                <span className="tasks__donename">{d.name}</span>
                <span className="tasks__donewhen">{formatHour(d.at, use24)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {/* Privacy mode: nothing to add or sort here, just the list as it stands (the capacity line has no names). */}
      {privacy ? (capacityNote ? <div className="tasks__adds">{capacityNote}</div> : null) : <div className="tasks__adds">
        <AddTask theme={settings.theme} todayIso={todayIso} onAdded={() => router.refresh()} />
        {ai && source === "live" ? <RambleButton theme={settings.theme} todayIso={todayIso} onAdded={() => router.refresh()} /> : null}
        {doneLabel ? (
          <button type="button" className="tasks__add tasks__done" aria-expanded={showDone} onClick={() => setShowDone((s) => !s)}>
            {doneLabel}
          </button>
        ) : null}
        {clarifyCount ? (
          <button type="button" className="tasks__add tasks__clarify" title={`${clarifyCount} in your Inbox and to-do emails to go through`} onClick={() => setClarifyOpen(true)}>
            Clarify
          </button>
        ) : null}
        {capacityNote}
      </div>}
    </section>
  );
}

function AddTask({ theme, todayIso, onAdded }: { theme: Theme; todayIso: string; onAdded: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [typed, setTyped] = useState(false);
  const close = () => {
    setAnchor(null);
    setTyped(false);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="tasks__add"
        onClick={() => btn.current && setAnchor(btn.current.getBoundingClientRect())}
      >
        + Add task
      </button>
      {anchor ? (
        <Popover anchor={anchor} theme={theme} onClose={close} hold={typed} ariaLabel="New task" className="taskedit">
          <div className="taskedit__head">
            <span className="taskedit__eyebrow">New task</span>
            <button type="button" className="taskedit__close" onClick={close} aria-label="Close">
              ×
            </button>
          </div>
          <NewTaskForm
            todayIso={todayIso}
            initial={{ due: todayIso }}
            onCancel={close}
            onDirty={setTyped}
            onAdded={() => {
              close();
              onAdded();
            }}
          />
        </Popover>
      ) : null}
    </>
  );
}

/** The empty state when Todoist isn't connected: say how, and where. */
function ConnectTodoist() {
  const query = Object.fromEntries(useSearchParams());
  return (
    <>
      <Link href={settingsHref("connections", query, "day")}>Connect Todoist</Link> to see what&rsquo;s due today.
    </>
  );
}
