"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { decimalHourToTimeInput, formatHour } from "@/lib/format";
import { buildPlan, minutesLabel, plannableTasks, type ScheduledTask } from "@/lib/plan";
import { taskMinutes } from "@/lib/task-minutes";
import type { ScheduleSuggestion } from "@/lib/llm/schedule-validate";
import type { DashboardSettings } from "@/lib/settings";
import { use24Hour } from "@/lib/settings";
import type { AgendaEvent, ArcWindow, SliceSource, Task, TodayInfo } from "@/lib/types";
import { useEventDetail } from "./EventDetail";
import { joinLink } from "@/lib/meeting-link";
import { StaleTag } from "./StaleTag";
import { useTaskDetail } from "./TaskDetail";

interface PlanCardProps {
  agenda: AgendaEvent[];
  tasks: Task[];
  today: TodayInfo;
  arc: ArcWindow;
  settings: DashboardSettings;
  sources: { calendar: SliceSource; tasks: SliceSource };
  /** Google's stored sign-in is dead — offer a reconnect link on the tag. */
  reconnect?: boolean;
  /** AI scheduling is available (model + Google configured). */
  aiSchedule?: boolean;
}

/** Show at most this many open gaps — the rest of the day can wait. */
const MAX_GAPS = 4;

/**
 * Replaces the agenda (the day arc already shows the schedule): a
 * countdown to the next event, and today's open time with Todoist tasks
 * that fit — one click blocks a task at the start of its gap on Google
 * Calendar (the Todoist task itself is never changed).
 */
export function PlanCard({ agenda, tasks, today, arc, settings, sources, reconnect, aiSchedule }: PlanCardProps) {
  const use24 = use24Hour(settings);
  const router = useRouter();
  const { open: openEvent } = useEventDetail();
  const { open: openTask } = useTaskDetail();

  // Tasks set aside this session ("suggest something else").
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // The AI's proposed schedule. Suggestions only: each needs its own Block click.
  const [ai, setAi] = useState<{ phase: "idle" | "thinking" | "ready"; items: ScheduleSuggestion[]; error: string | null }>({ phase: "idle", items: [], error: null });

  // Wind-down (⚙ setting, 9pm default): suggestions only run up to it, and
  // after it the card stops pointing at work entirely.
  const planEnd = Math.min(arc.to, settings.windDown);
  const windingDown = today.nowHour >= settings.windDown;

  const plan = useMemo(
    () => buildPlan(agenda, tasks, today.nowHour, planEnd, skipped),
    [agenda, tasks, today.nowHour, planEnd, skipped],
  );
  const canBlock = sources.calendar === "live";
  const hasTasks = sources.tasks !== "off";
  const gaps = plan.gaps.slice(0, MAX_GAPS);

  const scheduledIds = new Set(plan.scheduled.map((x) => x.task.id));
  const aiItems = ai.items.filter((i) => i.start >= today.nowHour - 1e-6 && !scheduledIds.has(i.taskId));
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  const suggestWithAi = async () => {
    setNotice(null);
    setAi({ phase: "thinking", items: [], error: null });
    const pool = plannableTasks(tasks, agenda, skipped);
    try {
      const res = await fetch("/api/plan/suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nowHour: today.nowHour,
          gaps: plan.gaps.map((g) => ({ start: g.start, end: g.end })),
          tasks: pool.map((t) => ({
            id: t.id,
            name: t.name,
            priority: t.priority,
            minutes: taskMinutes(t),
            due: t.due,
            overdueDays: t.overdueDays,
            deadline: t.deadline,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { suggestions?: ScheduleSuggestion[]; error?: string };
      if (!res.ok || !json.suggestions) throw new Error(json.error ?? "Couldn't get suggestions.");
      setAi({ phase: "ready", items: json.suggestions, error: null });
    } catch (err) {
      setAi({ phase: "idle", items: [], error: (err as Error).message });
    }
  };

  const skip = (taskId: string) => setSkipped((s) => new Set(s).add(taskId));

  // Blocking always starts at the beginning of the gap — "now" for a gap
  // that's already under way. It only creates the calendar event; the
  // Todoist task is left exactly as it was.
  const blockAt = async (task: Task, start: number, minutes: number) => {
    const taskId = task.id!;
    const end = start + minutes / 60;
    setPending(taskId);
    setNotice(null);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: task.name,
          date: today.iso,
          startTime: decimalHourToTimeInput(start),
          endTime: decimalHourToTimeInput(end),
          taskId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Couldn't add it (${res.status})`);
      setNotice({
        kind: "ok",
        text: `On your calendar ${formatHour(start, use24)}–${formatHour(end, use24)}. The task stays open in Todoist.`,
      });
      setAi((a) => ({ ...a, items: a.items.filter((i) => i.taskId !== taskId) }));
      router.refresh();
    } catch (err) {
      setNotice({ kind: "error", text: (err as Error).message });
    } finally {
      setPending(null);
    }
  };

  // Removes only the calendar block — the task itself is untouched.
  const unblock = async ({ task, event }: ScheduledTask) => {
    setPending(task.id!);
    setNotice(null);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(event.id!)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Couldn't remove it (${res.status})`);
      router.refresh();
    } catch (err) {
      setNotice({ kind: "error", text: (err as Error).message });
    } finally {
      setPending(null);
    }
  };

  const nothingConnected = sources.calendar === "off" && sources.tasks === "off";

  return (
    <section className="card column--plan">
      <div className="card__head">
        <h2 className="card__title">Plan</h2>
        {!nothingConnected && !windingDown && !plan.dayOver ? (
          <div className="card__count">{minutesLabel(plan.freeMinutes)} free</div>
        ) : null}
        <StaleTag source={sources.calendar} reconnect={reconnect} />
      </div>

      <div className="card__body">
        {nothingConnected ? (
          <p className="card__empty card__empty--first">
            Connect Google Calendar and Todoist to plan your day.
          </p>
        ) : (
          <>
            {plan.countdown ? (
              <Countdown
                countdown={plan.countdown}
                use24={use24}
                onOpen={(el) => openEvent(plan.countdown!.event, el)}
              />
            ) : (
              <p className="plan__breather plan__breather--top">
                Nothing else on the calendar today.
              </p>
            )}

            {windingDown ? (
              <p className="plan__winddown">Done planning for today — time to wind down.</p>
            ) : (
              <>
                <div className="plan__labelrow">
                  <div className="plan__label">{ai.phase === "ready" ? "Suggested plan" : "Open time"}</div>
                  {aiSchedule && canBlock && hasTasks && !plan.dayOver && gaps.length > 0 ? (
                    ai.phase === "ready" ? (
                      <button type="button" className="plan__ai" onClick={() => setAi({ phase: "idle", items: [], error: null })}>
                        Clear
                      </button>
                    ) : (
                      <button type="button" className="plan__ai" disabled={ai.phase === "thinking"} onClick={suggestWithAi}>
                        {ai.phase === "thinking" ? "Thinking…" : "Plan with AI"}
                      </button>
                    )
                  ) : null}
                </div>
                {ai.error ? <p className="plan__notice plan__notice--error" role="status">{ai.error}</p> : null}
                {ai.phase === "ready" ? (
                  aiItems.length === 0 ? (
                    <p className="card__empty">No suggestions that fit. Clear this to see your open time.</p>
                  ) : (
                    <>
                      <ul className="plan__slots">
                        {aiItems.map((i) => {
                          const task = taskById.get(i.taskId);
                          if (!task) return null;
                          return (
                            <li key={i.taskId} className="plan__slot plan__slot--ai">
                              <i className={`plan__prio plan__prio--p${task.priority}`} />
                              <button type="button" className="plan__task" onClick={(ev) => openTask(task, ev.currentTarget)}>
                                {task.name}
                                <span>
                                  {formatHour(i.start, use24)} – {formatHour(i.start + i.minutes / 60, use24)}
                                </span>
                                {i.reason ? <em className="plan__reason">{i.reason}</em> : null}
                              </button>
                              <div className="plan__actions">
                                <button
                                  type="button"
                                  className="plan__block"
                                  disabled={pending !== null}
                                  onClick={() => blockAt(task, i.start, i.minutes)}
                                  title="Put it on your calendar at this time"
                                >
                                  {pending === i.taskId ? "Adding…" : "Block"}
                                </button>
                                <button
                                  type="button"
                                  className="plan__skip"
                                  aria-label={`Dismiss the suggestion for ${task.name}`}
                                  title="Dismiss"
                                  onClick={() => setAi((a) => ({ ...a, items: a.items.filter((x) => x.taskId !== i.taskId) }))}
                                >
                                  ×
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="plan__hint">AI suggestions. Nothing goes on your calendar until you press Block.</p>
                    </>
                  )
                ) : plan.dayOver ? (
                  <p className="card__empty">That’s the day — nothing left to plan.</p>
                ) : gaps.length === 0 ? (
                  <p className="card__empty">
                    Booked solid until {formatHour(planEnd, use24)}.
                  </p>
                ) : (
                  <ul className="plan__gaps">
                    {gaps.map((g) => (
                      <li key={g.start} className="plan__gap">
                        <div className="plan__gap-head">
                          <span className="plan__gap-time">
                            {formatHour(g.start, use24)} – {formatHour(g.end, use24)}
                          </span>
                          <span className="plan__gap-len">{minutesLabel(g.minutes)}</span>
                        </div>
                        {g.suggestions.length > 0 ? (
                          <ul className="plan__slots">
                            {g.suggestions.map((sug) => (
                              <li key={sug.task.id} className="plan__slot">
                                <i className={`plan__prio plan__prio--p${sug.task.priority}`} />
                                <button
                                  type="button"
                                  className="plan__task"
                                  onClick={(ev) => openTask(sug.task, ev.currentTarget)}
                                >
                                  {sug.task.name}
                                  <span>{minutesLabel(sug.minutes)}</span>
                                </button>
                                <div className="plan__actions">
                                  {canBlock ? (
                                    <button
                                      type="button"
                                      className="plan__block"
                                      disabled={pending !== null}
                                      onClick={() => blockAt(sug.task, g.start, sug.minutes)}
                                      title={`Put it on your calendar, ${formatHour(g.start, use24)}–${formatHour(g.start + sug.minutes / 60, use24)}`}
                                    >
                                      {pending === sug.task.id ? "Adding…" : "Block"}
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="plan__skip"
                                    aria-label={`Suggest something other than ${sug.task.name}`}
                                    title="Suggest something else"
                                    onClick={() => skip(sug.task.id!)}
                                  >
                                    ↻
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="plan__breather">
                            {hasTasks
                              ? "Nothing on your list fits — a breather."
                              : "Connect Todoist to fill this."}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {plan.scheduled.length > 0 ? (
                  <>
                    <div className="plan__label plan__label--gap">Scheduled</div>
                    <ul className="plan__slots">
                      {plan.scheduled.map((st) => (
                        <li key={st.task.id} className="plan__slot plan__slot--scheduled">
                          <i className="plan__check" aria-hidden="true" />
                          <button
                            type="button"
                            className="plan__task"
                            onClick={(ev) => openTask(st.task, ev.currentTarget)}
                          >
                            {st.task.name}
                            <span>
                              {formatHour(st.event.start, use24)} – {formatHour(st.event.end, use24)}
                            </span>
                          </button>
                          <div className="plan__actions">
                            <button
                              type="button"
                              className="plan__unblock"
                              disabled={pending !== null}
                              onClick={() => unblock(st)}
                              title="Remove this block from your calendar (the task stays in Todoist)"
                            >
                              {pending === st.task.id ? "Removing…" : "Unblock"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </>
            )}

            {notice ? (
              <p className={`plan__notice plan__notice--${notice.kind}`} role="status">
                {notice.text}
              </p>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

/** Ring + number: how long until the next event (or how long is left in this one). */
function Countdown({
  countdown: { mode, minutes, fraction, event, thenMinutes },
  use24,
  onOpen,
}: {
  countdown: NonNullable<ReturnType<typeof buildPlan>["countdown"]>;
  use24: boolean;
  onOpen: (el: HTMLElement) => void;
}) {
  const R = 20;
  const C = 2 * Math.PI * R;
  const join = joinLink({ mode, minutes, event });
  const sub =
    mode === "now"
      ? `left in this event${thenMinutes != null ? ` · next in ${minutesLabel(thenMinutes)}` : ""}`
      : `until your next event · ${formatHour(event.start, use24)}`;
  return (
    <div
      className={`plan__clock plan__clock--${mode}`}
      role="button"
      tabIndex={0}
      aria-label={`${minutesLabel(minutes)} ${sub}. Show event`}
      onClick={(ev) => onOpen(ev.currentTarget)}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          onOpen(ev.currentTarget);
        }
      }}
    >
      <svg className="plan__ring" viewBox="0 0 48 48" aria-hidden="true">
        <circle className="plan__ring-track" cx="24" cy="24" r={R} />
        <circle
          className="plan__ring-fill"
          cx="24"
          cy="24"
          r={R}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - Math.max(0, Math.min(1, fraction)))}
          transform="rotate(-90 24 24)"
        />
      </svg>
      <div className="plan__clock-text">
        <div className="plan__clock-big">{minutesLabel(minutes)}</div>
        <div className="plan__clock-sub">{sub}</div>
      </div>
      {join ? (
        <a
          className="plan__join"
          href={join}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(ev) => ev.stopPropagation()}
        >
          Join
        </a>
      ) : null}
    </div>
  );
}
