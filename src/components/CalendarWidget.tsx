"use client";

import type { ReactNode } from "react";
import { agendaRows, aheadDays, dayEvents } from "@/lib/calendar-agenda";
import { useHiddenBanners } from "@/lib/banner-state";
import { formatHour } from "@/lib/format";
import { minutesLabel } from "@/lib/plan";
import type { AgendaEvent, SliceSource, TodayInfo, WeekDay } from "@/lib/types";
import { useNowSeconds } from "@/lib/use-now";
import { useEventDetail } from "./EventDetail";
import { SourceMark } from "./SourceMark";
import { unanswered } from "@/lib/event-status";
import { StaleTag } from "./StaleTag";
import { useWidgetSize } from "./WidgetSize";

/**
 * The calendar as a widget: which design it uses depends on its size (`widgetForm` in `lib/widgets.ts`).
 * - "agenda" (short or narrow): what's left of today as a list, with the free time between events,
 *   all-day events as one line; laid out side by side ("row") when it's wide but only a few rows tall.
 * - "day": the hour grid (`DayCalendar`, passed in as `day`).
 * - "day" + "ahead" (9+ columns): the hour grid with the coming days beside it.
 * Outside the widget grid it's just the hour grid.
 */
export function CalendarWidget({
  day,
  agenda,
  allDay,
  today,
  windDown,
  use24,
  week,
  source,
  reconnect = false,
  error = null,
  asOf = null,
  frozen = false,
  googleMark = true,
}: {
  day: ReactNode;
  agenda: AgendaEvent[];
  allDay: AgendaEvent[];
  today: TodayInfo;
  windDown: number;
  use24: boolean;
  week: WeekDay[] | null;
  source: SliceSource;
  reconnect?: boolean;
  error?: string | null;
  asOf?: number | null;
  frozen?: boolean;
  /** The Google Calendar logo: only when Google is a source, not for a calendar made only of links. */
  googleMark?: boolean;
}) {
  const size = useWidgetSize();
  if (!size) return <>{day}</>;
  if (size.form.includes("agenda")) {
    return (
      <CalendarAgenda
        agenda={agenda}
        allDay={allDay}
        today={today}
        windDown={windDown}
        use24={use24}
        source={source}
        reconnect={reconnect}
        error={error}
        asOf={asOf}
        frozen={frozen}
        googleMark={googleMark}
        row={size.form.includes("row")}
      />
    );
  }
  if (size.form.includes("ahead")) {
    return (
      <div className="card calwide">
        {day}
        <CalendarAhead week={week} use24={use24} />
      </div>
    );
  }
  return <>{day}</>;
}

function CalendarAgenda({
  agenda,
  allDay: allAllDay,
  today,
  windDown,
  use24,
  source,
  reconnect,
  error,
  asOf,
  frozen,
  googleMark,
  row,
}: {
  agenda: AgendaEvent[];
  allDay: AgendaEvent[];
  today: TodayInfo;
  windDown: number;
  use24: boolean;
  source: SliceSource;
  reconnect: boolean;
  error: string | null;
  asOf: number | null;
  frozen: boolean;
  googleMark: boolean;
  row: boolean;
}) {
  const { open, isSelected } = useEventDetail();
  const hidden = useHiddenBanners();
  const nowHour = useNowSeconds(today, frozen, 60) / 3600;
  const allDay = allAllDay.filter((e) => !hidden.has(e.id ?? e.name));
  // Free time runs to wind-down, or midnight once it's past that.
  const rows = agendaRows(agenda, nowHour, Math.max(windDown, Math.min(24, nowHour)));
  const events = rows.filter((r) => r.kind === "event").length;
  const t = (h: number) => formatHour(h, use24);
  // With a last good read the rows still show, under "As of …".
  const failed = source === "mock" && !asOf;

  return (
    <section className={`card vagenda${row ? " vagenda--row" : ""}${asOf ? " vagenda--stale" : ""}`} aria-label="Today's calendar">
      <div className="card__head vagenda__head">
        <h2 className="card__title">
          {googleMark ? <SourceMark source="gcal" /> : null}
          Today
          <StaleTag source={source} reconnect={reconnect} asOf={asOf} timezone={today.timezone} use24={use24} />
        </h2>
        {failed ? null : <div className="card__count">{events ? `${events} left` : "Nothing left"}</div>}
      </div>
      {failed ? (
        <p className="card__error" role="alert">
          Couldn&rsquo;t load today&rsquo;s events. {error ?? "See the notice above."}
        </p>
      ) : (
        <div className="vagenda__body">
          {allDay.length ? (
            <ul className="vagenda__allday" aria-label="All day">
              {allDay.map((e) => (
                <li key={e.id ?? e.name}>
                  <button type="button" className="week__banner vcal__banner" data-color={e.color} title={e.name} onClick={(ev) => open(e, ev.currentTarget)}>
                    {e.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <ol className="vagenda__rows">
            {rows.map((r) =>
              r.kind === "free" ? (
                <li key={`free-${r.start}`} className="vagenda__free">
                  <span className="vagenda__time">{r.start <= nowHour ? "Now" : t(r.start)}</span>
                  <span className="vagenda__free-label">
                    Free {r.start <= nowHour ? `until ${t(r.end)}` : `to ${t(r.end)}`}
                    <span className="vagenda__dur"> · {minutesLabel(Math.round((r.end - r.start) * 60))}</span>
                  </span>
                </li>
              ) : (
                <li key={r.event.id ?? `${r.event.name}@${r.event.start}`}>
                  <button
                    type="button"
                    className={`vagenda__event vagenda__event--${r.event.kind}${r.now ? " vagenda__event--now" : ""}${r.event.free ? " vagenda__event--free" : ""}${unanswered(r.event) ? " vagenda__event--invite" : ""}${isSelected(r.event) ? " vagenda__event--on" : ""}`}
                    data-color={r.event.color}
                    onClick={(ev) => open(r.event, ev.currentTarget)}
                  >
                    <span className="vagenda__time">
                      {r.now ? "Now" : t(r.event.start)}
                      <span className="vagenda__end">{t(r.event.end)}</span>
                    </span>
                    <span className="vagenda__what">
                      <span className="vagenda__name">{r.event.name}</span>
                      {r.event.where ? <span className="vagenda__where">{r.event.where}</span> : null}
                    </span>
                  </button>
                </li>
              ),
            )}
            {rows.length === 0 ? <li className="vagenda__none">Nothing else today.</li> : null}
          </ol>
        </div>
      )}
    </section>
  );
}

/** The wide form's side panel: the next few days that have something on them. */
function CalendarAhead({ week, use24 }: { week: WeekDay[] | null; use24: boolean }) {
  const { open } = useEventDetail();
  const days = aheadDays(week);
  return (
    <aside className="calahead" aria-label="Coming days">
      <h3 className="calahead__title">Coming up</h3>
      {days.length === 0 ? (
        <p className="calahead__none">{week ? "Nothing on the next six days." : "The coming days couldn't be read."}</p>
      ) : (
        days.map((d) => {
          const evs = dayEvents(d);
          return (
            <section key={d.iso} className="calahead__day">
              <h4 className="calahead__date">
                {d.name} <span>{d.date}</span>
              </h4>
              <ul>
                {evs.map((e) => (
                  <li key={e.id ?? `${e.name}@${e.start}`}>
                    <button type="button" className={`calahead__ev vagenda__event--${e.kind}`} data-color={e.color} onClick={(ev) => open(e, ev.currentTarget)}>
                      <span className="calahead__time">{e.allDay ? "All day" : formatHour(e.start, use24)}</span>
                      <span className="calahead__name">{e.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </aside>
  );
}
