"use client";

import { closeDay, reopenDay } from "@/lib/day-closed-state";
import { tomorrowGlance } from "@/lib/tomorrow-glance";
import type { Weather, WeekDay } from "@/lib/types";
import { offerUndo } from "@/lib/undo";

/**
 * The task card once the night review has closed the day: no list, no counts, just tomorrow at a
 * glance and a way back in. It holds until morning (`isDayClosed`), in this browser only.
 */
export function DayClosed({ tomorrow, forecast, use24, left }: { tomorrow: WeekDay | null; forecast?: Weather["tomorrow"]; use24: boolean; left: number }) {
  const glance = tomorrowGlance(tomorrow, forecast, use24);
  const reopen = () => {
    const was = reopenDay();
    if (was) offerUndo("Today reopened", async () => closeDay(was));
  };
  return (
    <section className="card column--tasks dayclosed" aria-label="Day closed">
      <div className="card__head">
        <h2 className="card__title">Day closed</h2>
      </div>
      <div className="card__body dayclosed__body">
        <p className="dayclosed__lead">
          {left ? `${left === 1 ? "One open task" : `${left} open tasks`} can wait until morning.` : "Nothing is left for today."} Rest well.
        </p>
        {glance.length ? (
          <dl className="eod__glance dayclosed__glance" aria-label="Tomorrow at a glance">
            {glance.map((l) => (
              <div key={l.kind} className={`eod__line eod__line--${l.kind}`}>
                <dt>{l.label}</dt>
                <dd title={l.text}>{l.text}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <button type="button" className="rq__btn dayclosed__reopen" onClick={reopen}>
          Reopen today
        </button>
      </div>
    </section>
  );
}
