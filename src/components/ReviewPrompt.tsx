"use client";

import { isDayClosed } from "@/lib/day-closed";
import { useClosedDay } from "@/lib/day-closed-state";
import { promptText, type ReviewMode } from "@/lib/day-review";
import { reviewWants } from "@/lib/prompt-slot";
import { hideReviewPrompt, setReviewOpen, useReviewLater, useReviewOpen } from "@/lib/review-state";

/**
 * Whether the day review banner has something to offer: once for each review, until it's done or
 * put off. A closed day asks nothing more of you until morning, and in the morning the Overdue
 * group already shows the same tasks (`overdueShown`), so overdue is said in one place.
 */
export function useReviewPrompt({
  count,
  mode,
  todayIso,
  nowHour,
  morningHour,
  overdueShown,
}: {
  count: number;
  mode: ReviewMode;
  todayIso: string;
  nowHour: number;
  /** When a closed day opens again (⚙ day start). */
  morningHour: number;
  overdueShown: boolean;
}): boolean {
  const later = useReviewLater();
  const open = useReviewOpen();
  const closedOn = useClosedDay();
  return reviewWants({ count, mode, open, later, slot: `${todayIso}:${mode}`, closed: isDayClosed(closedOn, todayIso, nowHour, morningHour), overdueShown });
}

/** The banner that offers the day review (shown by the prompt slot when `useReviewPrompt` says so). */
export function ReviewPrompt({ count, mode, todayIso }: { count: number; mode: ReviewMode; todayIso: string }) {
  const slot = `${todayIso}:${mode}`;
  return (
    <section className={`attn review-prompt review-prompt--${mode}`} aria-label="Day review">
      <span>{promptText(count, mode)}</span>
      <span className="review-prompt__actions">
        <button
          type="button"
          className="review-prompt__go"
          onClick={() => {
            setReviewOpen(true);
          }}
        >
          Go through {count === 1 ? "it" : "them"}
        </button>
        <button type="button" className="review-prompt__later" onClick={() => hideReviewPrompt(slot)}>
          Later
        </button>
      </span>
    </section>
  );
}
