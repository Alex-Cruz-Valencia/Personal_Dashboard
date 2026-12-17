"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { setClarifyOpen } from "@/lib/clarify-open";
import { setReviewOpen } from "@/lib/review-state";
import { weeklyPromptText, weeklyReviewDue, weeklySlot, type WeeklyReviewDay } from "@/lib/weekly-review";
import { hideWeeklyPrompt, setWeeklyOpen, useWeeklyHidden, useWeeklyOpen, WEEKLY_EVENT } from "@/lib/weekly-review-state";

/** Open the weekly review in the task card, closing the other passes that use it. */
export function openWeeklyReview() {
  setReviewOpen(false);
  setClarifyOpen(false);
  setWeeklyOpen(true);
}

/**
 * Whether the once-a-week line has something to offer: the chosen afternoon, until the review is
 * done or put off. Also listens for ⌘K's "Weekly review" and `?review=week`, so the prompt slot
 * calls it always; `enabled` (tasks live, privacy off) decides whether it does anything.
 */
export function useWeeklyPrompt({ enabled, day, todayIso, nowHour }: { enabled: boolean; day: WeeklyReviewDay; todayIso: string; nowHour: number }): boolean {
  const hidden = useWeeklyHidden();
  const open = useWeeklyOpen();
  const asked = useSearchParams().get("review") === "week";

  useEffect(() => {
    if (!enabled) return;
    if (asked) openWeeklyReview();
    window.addEventListener(WEEKLY_EVENT, openWeeklyReview);
    return () => window.removeEventListener(WEEKLY_EVENT, openWeeklyReview);
  }, [enabled, asked]);

  return enabled && !open && hidden !== weeklySlot(todayIso) && weeklyReviewDue(day, todayIso, nowHour);
}

/** The quiet once-a-week line that offers the weekly review (shown by the prompt slot when it's due). */
export function WeeklyPrompt({ todayIso, slipped, clarify }: { todayIso: string; slipped: number; clarify: number | null }) {
  const slot = weeklySlot(todayIso);
  return (
    <section className="attn review-prompt review-prompt--week" aria-label="Weekly review">
      <span>{weeklyPromptText(slipped, clarify)}</span>
      <span className="review-prompt__actions">
        <button type="button" className="review-prompt__go" onClick={openWeeklyReview}>
          Start
        </button>
        <button type="button" className="review-prompt__later" onClick={() => hideWeeklyPrompt(slot)}>
          Later
        </button>
      </span>
    </section>
  );
}
