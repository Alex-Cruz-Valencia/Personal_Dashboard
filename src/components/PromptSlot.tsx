"use client";

import { useState, type ReactNode } from "react";
import { freeSpans } from "@/lib/attention";
import { reviewMode, reviewTasks } from "@/lib/day-review";
import { isDayClosed } from "@/lib/day-closed";
import { useClosedDay } from "@/lib/day-closed-state";
import type { GoogleErrorHelp } from "@/lib/google/sign-in-help";
import { moreLabel, overdueInList, pickPrompt, sourceWants, type PromptKind } from "@/lib/prompt-slot";
import { useResumeAsk } from "@/lib/resume-prompt";
import { useReviewOpen } from "@/lib/review-state";
import type { ShownSettings } from "@/lib/settings";
import type { LookInput } from "@/lib/since-last-look";
import type { SourceIssue } from "@/lib/source-issues";
import type { AgendaEvent, Task } from "@/lib/types";
import { slippedTasks } from "@/lib/weekly-review";
import { useWeeklyOpen } from "@/lib/weekly-review-state";
import { DoNextPin, useDoNext } from "./Highlight";
import { ResumePrompt } from "./ResumePrompt";
import { ReviewPrompt, useReviewPrompt } from "./ReviewPrompt";
import { SinceLine, useSinceLastLook } from "./SinceLastLook";
import { SourceNotice } from "./SourceNotice";
import { useTaskDetail } from "./TaskDetail";
import { useWeeklyPrompt, WeeklyPrompt } from "./WeeklyPrompt";

/**
 * The one prompt slot above the calendar. Every banner that wants attention says whether it has
 * something (a hook each, so their state keeps running while hidden); `pickPrompt` picks one, in
 * the order in `lib/prompt-slot.ts`, and the rest wait behind a quiet "n more" that opens them in
 * place. A broken source is first in that order, so it is never behind "n more".
 */
export function PromptSlot({
  issues,
  connectError,
  googleEnding,
  tasks,
  tasksLive,
  agenda,
  calendarLive,
  settings,
  todayIso,
  timeZone,
  nowHour,
  use24,
  privacy,
  demo,
  clarifyCount,
  since,
}: {
  issues: SourceIssue[];
  connectError: GoogleErrorHelp | null;
  googleEnding: string | null;
  tasks: Task[];
  tasksLive: boolean;
  agenda: AgendaEvent[];
  /** The calendar is live and writable, so "Do next" may name the next free stretch. */
  calendarLive: boolean;
  settings: ShownSettings;
  todayIso: string;
  timeZone: string;
  nowHour: number;
  use24: boolean;
  privacy: boolean;
  demo: boolean;
  clarifyCount: number | null;
  /** Ids and times only, from live slices, for "Since you last looked". */
  since: Pick<LookInput, "messages" | "events" | "tasks">;
}) {
  const { openMenu } = useTaskDetail();
  const [expanded, setExpanded] = useState(false);
  const live = tasksLive && !privacy;

  // While the task card is busy with a review, or the day is closed, it suggests nothing.
  const reviewing = useReviewOpen();
  const weeklyOpen = useWeeklyOpen();
  const closed = isDayClosed(useClosedDay(), todayIso, nowHour, settings.dayStart);

  const mode = reviewMode(nowHour, settings.windDown);
  const reviewCount = live ? reviewTasks(tasks, mode).length : 0;
  const review = useReviewPrompt({ count: reviewCount, mode, todayIso, nowHour, morningHour: settings.dayStart, overdueShown: overdueInList(tasks, settings.density) });
  const weekly = useWeeklyPrompt({ enabled: live, day: settings.weeklyReview, todayIso, nowHour });

  const gap = calendarLive ? freeSpans(agenda, Math.max(nowHour, settings.dayStart), Math.min(settings.dayEnd, settings.windDown), 15)[0] ?? null : null;
  const nextUp = useDoNext({ tasks, nowHour, windDown: settings.windDown, gap, use24 });

  const ask = useResumeAsk();
  const resumeWants = Boolean(ask && tasks.some((t) => t.id === ask.id)) && !privacy && tasksLive;

  const look = useSinceLastLook({ todayIso, timeZone, use24, off: privacy || demo, ...since });

  const { winner, rest } = pickPrompt({
    source: sourceWants(issues, connectError, googleEnding),
    resume: resumeWants,
    review: live && review,
    weekly: live && weekly,
    highlight: live && settings.doNext !== "off" && !reviewing && !weeklyOpen && !closed && nextUp !== null,
    since: look !== null,
  });
  if (!winner) return null;

  const render = (kind: PromptKind): ReactNode => {
    switch (kind) {
      case "source":
        return <SourceNotice issues={issues} connectError={connectError} googleEnding={googleEnding} />;
      case "resume":
        return (
          <div className="pslot__panel">
            <ResumePrompt tasks={tasks} />
          </div>
        );
      case "review":
        return <ReviewPrompt count={reviewCount} mode={mode} todayIso={todayIso} />;
      case "weekly":
        return <WeeklyPrompt todayIso={todayIso} slipped={slippedTasks(tasks).length} clarify={clarifyCount} />;
      case "highlight":
        return nextUp ? (
          <div className="pslot__panel">
            <DoNextPin
              next={nextUp}
              onOpen={(task, el) => {
                const r = el.getBoundingClientRect();
                openMenu(task, r.left + 12, r.bottom, el);
              }}
            />
          </div>
        ) : null;
      case "since":
        return look ? <SinceLine look={look} /> : null;
    }
  };

  const open = expanded && rest.length > 0;
  return (
    <div className="pslot" data-prompt={winner}>
      <div className="pslot__lead">
        <div className="pslot__winner">{render(winner)}</div>
        {rest.length ? (
          <button type="button" className="pslot__more" aria-expanded={open} aria-controls="pslot-rest" onClick={() => setExpanded(!open)}>
            {open ? "Show less" : moreLabel(rest.length)}
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="pslot__rest" id="pslot-rest">
          {rest.map((k) => (
            <div key={k} className="pslot__item">
              {render(k)}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
