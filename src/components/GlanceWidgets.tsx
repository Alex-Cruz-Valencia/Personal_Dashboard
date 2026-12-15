import { upNext } from "@/lib/attention";
import { formatHour } from "@/lib/format";
import { rankTasks } from "@/lib/mcp/focus";
import { CHANNELS, channelCounts, type Message } from "@/lib/messages";
import type { AgendaEvent, Task, Weather } from "@/lib/types";

/**
 * The small widgets of the widgets layout (prototype). Each is a plain card that shows more as its
 * widget gets taller, like a phone's Small / Medium / Large: the extra lines carry `.glance__more`,
 * which the grid's container query shows only from three rows up, and as many fit as the height allows. Read-only; the full cards stay the place to act.
 */

function minutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

export function NextUpGlance({ agenda, nowHour, use24 }: { agenda: AgendaEvent[]; nowHour: number; use24: boolean }) {
  const next = upNext(agenda, nowHour);
  const after = next
    ? agenda
        .filter((e) => !e.allDay && !e.free && e.start >= (next.mode === "now" ? next.event.end : next.event.start) && e !== next.event)
        .sort((a, b) => a.start - b.start)
        .slice(0, 5)
    : [];
  return (
    <section className="card glance" aria-label="Next up">
      <p className="glance__tag">{next?.mode === "now" ? "Now" : "Next up"}</p>
      {next ? (
        <>
          <p className="glance__main">{next.name}</p>
          <p className="glance__sub">
            {next.mode === "now"
              ? `until ${formatHour(next.event.end, use24)} · ${minutes(next.minutes)} left`
              : `${formatHour(next.event.start, use24)} · in ${minutes(next.minutes)}`}
          </p>
          {after.length ? (
            <ul className="glance__more">
              {after.map((e) => (
                <li key={`${e.name}-${e.start}`}>
                  <span>{formatHour(e.start, use24)}</span> {e.name}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="glance__main glance__main--quiet">Nothing else today</p>
      )}
    </section>
  );
}

export function FocusGlance({ tasks, todayIso, nowHour }: { tasks: Task[]; todayIso: string; nowHour: number }) {
  const ranked = rankTasks(tasks, todayIso, nowHour);
  const [top, ...rest] = ranked;
  return (
    <section className="card glance" aria-label="Focus">
      <p className="glance__tag">Focus</p>
      {top ? (
        <>
          <p className="glance__main">{top.name}</p>
          <p className="glance__sub">{[top.why[0], top.project].filter(Boolean).join(" · ")}</p>
          {rest.length ? (
            <ul className="glance__more">
              {rest.slice(0, 6).map((x) => (
                <li key={x.id ?? x.name}>{x.name}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="glance__main glance__main--quiet">Nothing due today</p>
      )}
    </section>
  );
}

export function InboxGlance({ messages }: { messages: Message[] }) {
  const counts = channelCounts(messages);
  const total = counts.reduce((n, c) => n + c.count, 0);
  const newest = [...messages].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
  return (
    <section className="card glance" aria-label="Messages">
      <p className="glance__tag">Messages</p>
      <p className="glance__main">{total ? `${total} waiting` : "All clear"}</p>
      {counts.length ? (
        <p className="glance__sub">
          {counts.map((c) => `${c.count} ${CHANNELS.find((x) => x.id === c.channel)?.short ?? c.channel}`).join(" · ")}
        </p>
      ) : null}
      {newest ? (
        <ul className="glance__more">
          <li>
            <span>{newest.from}</span> {newest.where}
          </li>
        </ul>
      ) : null}
    </section>
  );
}

export function WeatherGlance({ weather }: { weather: Weather }) {
  const rain = weather.rainWindow;
  return (
    <section className="card glance" aria-label="Weather">
      <p className="glance__tag">{weather.place || "Weather"}</p>
      <p className="glance__main glance__main--big">{Math.round(weather.tempNow)}°</p>
      <p className="glance__sub">
        {weather.condition}
        {weather.high !== undefined && weather.low !== undefined ? ` · ${Math.round(weather.high)}° / ${Math.round(weather.low)}°` : ""}
      </p>
      {rain ? <p className="glance__more">Rain likely around {formatHour(rain.start, false)} ({Math.round(rain.chance)}%)</p> : null}
    </section>
  );
}
