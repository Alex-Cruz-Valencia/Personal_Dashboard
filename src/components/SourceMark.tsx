/**
 * The small Todoist / Google Calendar mark beside a card's heading, saying where its rows come
 * from — the same idea as the Gmail and Slack icons in the Messages strip. ⚙ Source logos
 * (`data-logos="off"` on .morning) hides it. Decorative: `title` names the source for a pointer,
 * the heading's own text stays the accessible name.
 */
const SOURCES = {
  todoist: { name: "Todoist", color: "/icons/todoist.svg" },
  gcal: { name: "Google Calendar", color: "/icons/google-calendar.svg" },
} as const;

export function SourceMark({ source }: { source: keyof typeof SOURCES }) {
  const s = SOURCES[source];
  return (
    <span className={`srcmark srcmark--${source}`} title={`From ${s.name}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 14px static icon; next/image adds nothing here */}
      <img src={s.color} alt="" width={14} height={14} />
    </span>
  );
}
