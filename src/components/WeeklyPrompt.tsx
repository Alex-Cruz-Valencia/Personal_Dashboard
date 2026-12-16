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
 * The quiet once-a-week line that offers the weekly review, on the chosen afternoon until it's done
 * or put off. Also listens for ⌘K's "Weekly review" and `?review=week`, so it's mounted whenever
 * tasks are live, prompt or not.
 */
export function WeeklyPrompt({ day, todayIso, nowHour, slipped, clarify }: { day: WeeklyReviewDay; todayIso: string; nowHour: number; slipped: number; clarify: number | null }) {
  const hidden = useWeeklyHidden();
  const open = useWeeklyOpen();
  const asked = useSearchParams().get("review") === "week";
  const slot = weeklySlot(todayIso);

  useEffect(() => {
    if (asked) openWeeklyReview();
    window.addEventListener(WEEKLY_EVENT, openWeeklyReview);
    return () => window.removeEventListener(WEEKLY_EVENT, openWeeklyReview);
  }, [asked]);

  if (open || hidden === slot || !weeklyReviewDue(day, todayIso, nowHour)) return null;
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
