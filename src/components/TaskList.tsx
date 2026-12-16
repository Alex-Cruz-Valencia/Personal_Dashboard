"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { settingsHref } from "@/lib/settings-registry";
import { buildTasks, taskCountLabel } from "@/lib/format";
import { closedDayFor, isDayClosed } from "@/lib/day-closed";
import { useClosedDay } from "@/lib/day-closed-state";
import { reviewMode, reviewTasks } from "@/lib/day-review";
import { isStuck, movedLabel } from "@/lib/deferrals";
import { setReviewOpen, useReviewOpen } from "@/lib/review-state";
import { formatHour } from "@/lib/format";
import { blockedTasks } from "@/lib/plan";
import { setDraggedTask } from "@/lib/task-drag";
import { uncompleteRequest } from "@/lib/task-undo";
import { offerUndo, write } from "@/lib/undo";
import { use24Hour, type ShownSettings, type Theme } from "@/lib/settings";
import type { AgendaEvent, SliceSource, Task, Weather, WeekDay } from "@/lib/types";
import { NewTaskForm } from "./NewTaskForm";
import { Popover } from "./Popover";
import { RambleButton } from "./Ramble";
import { StaleTag } from "./StaleTag";
import { useTaskDetail } from "./TaskDetail";
import { setClarifyOpen } from "@/lib/clarify-open";
import { DayClosed } from "./DayClosed";
import { DayReview } from "./DayReview";
import { SourceMark } from "./SourceMark";
import { usePrivacy } from "./Privacy";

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
  /** Today's events, to show which tasks are already blocked on the calendar. */
  agenda: AgendaEvent[];
  /** The calendar is live, so a task can be dragged onto it. */
  canPlan: boolean;
}

export function TaskList({ headExtra = null, tasks, error: loadError = null, asOf = null, timezone, settings, source, ai = false, clarifyCount = null, todayIso, nowHour, tomorrow, forecast, agenda, canPlan }: TaskListProps) {
  const router = useRouter();
  const { openMenu, isSelected } = useTaskDetail();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const reviewing = useReviewOpen();
  const privacy = usePrivacy();
  const closedOn = useClosedDay();

  // Sample tasks keep their reference labels ("EOD"); live ones follow ⚙ Time.
  const use24 = use24Hour(settings); // a plain function, but named like a hook: call it unconditionally
  // A failed read with no last good copy shows the error; with one, its rows, read-only.
  const stale = source === "mock" && Boolean(asOf);
  const failed = source === "mock" && !stale;
  const rows = buildTasks(tasks, settings.density, source === "live" ? use24 : undefined);
  const taskIds = new Set(tasks.map((t) => t.id));
  const doneVisible = new Set([...done].filter((id) => taskIds.has(id)));
  const blocked = blockedTasks(agenda);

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

  if (reviewing && !privacy) {
    const mode = reviewMode(nowHour, settings.windDown);
    return (
      <section className="card column--tasks">
        <DayReview
          tasks={reviewTasks(tasks, mode)}
          mode={mode}
          todayIso={todayIso}
          tomorrow={tomorrow}
          use24={use24}
          ai={ai}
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
        {/* Last good rows are for reading: no checking, menus or dragging until Todoist answers. */}
        <ul className={`tasks${stale ? " tasks--stale" : ""}`} inert={stale || undefined}>
          {rows.map((t, i) => {
            const id = t.id ?? "";
            const isDone = id ? doneVisible.has(id) : false;
            const isBusy = id ? busy.has(id) : false;
            const canCheck = Boolean(id) && !isBusy && !isDone;
            const task = tasks.find((x) => x.id === id);
            const block = blocked.get(id);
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
                    {/* No project name (privacy mode) means no "#" either: a lone mark on its own line says nothing. */}
                    {t.place ? (
                      <span className="task__place">
                        {t.place}
                        <span className="task__hash" style={t.projectColor ? { color: t.projectColor } : undefined} aria-hidden>#</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {error ? <p className="tasks__error">{error}</p> : null}
      </div>
      {/* Privacy mode: nothing to add or sort here, just the list as it stands. */}
      {privacy ? null : <div className="tasks__adds">
        <AddTask theme={settings.theme} todayIso={todayIso} onAdded={() => router.refresh()} />
        {ai && source === "live" ? <RambleButton theme={settings.theme} todayIso={todayIso} onAdded={() => router.refresh()} /> : null}
        {clarifyCount ? (
          <button type="button" className="tasks__add tasks__clarify" title={`${clarifyCount} in your Inbox and to-do emails to go through`} onClick={() => setClarifyOpen(true)}>
            Clarify
          </button>
        ) : null}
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
