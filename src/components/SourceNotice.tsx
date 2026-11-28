import { groupIssues, type IssueGroup, type SourceIssue } from "@/lib/source-issues";

function list(whats: string[]): string {
  if (whats.length <= 1) return whats[0] ?? "";
  return `${whats.slice(0, -1).join(", ")} and ${whats[whats.length - 1]}`;
}

function Line({ g }: { g: IssueGroup }) {
  return (
    <li className={`source-notice__item source-notice__item--${g.kind}`}>
      <strong>{g.reason}.</strong> <span className="source-notice__what">Not loading: {list(g.whats)}.</span>
      {g.fix ? (
        <>
          {" "}
          {g.fix.href ? (
            <a
              className="source-notice__link"
              href={g.fix.href}
              {...(g.fix.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
            >
              {g.fix.text}
            </a>
          ) : (
            <span>{g.fix.text}</span>
          )}
        </>
      ) : null}
    </li>
  );
}

/**
 * Names every read that failed this render: the service, the cause, what's missing, and the
 * fix. Nothing on the page fails quietly; this is where it says so. Renders nothing when
 * every configured source answered.
 */
export function SourceNotice({ issues, connectFailed = false }: { issues: SourceIssue[]; connectFailed?: boolean }) {
  const groups = groupIssues(issues);
  if (!connectFailed && !groups.length) return null;
  const urgent = groups.some((g) => g.kind === "auth" || g.kind === "error");
  return (
    <section
      className={`source-notice${urgent ? " source-notice--urgent" : ""}`}
      role={urgent ? "alert" : "status"}
      aria-label="Something isn't loading"
    >
      <ul className="source-notice__list">
        {connectFailed ? (
          <li className="source-notice__item">
            <strong>Couldn&apos;t connect Google.</strong> Nothing changed.{" "}
            <a className="source-notice__link" href="/api/auth/google">
              Try again
            </a>
          </li>
        ) : null}
        {groups.map((g) => (
          <Line key={`${g.service}|${g.reason}`} g={g} />
        ))}
      </ul>
    </section>
  );
}

/** The one-line reason a card shows in place of its content, e.g. for the task card. */
export function cardError(issues: SourceIssue[], what: string): string | null {
  const i = issues.find((x) => x.what === what);
  return i ? `${i.reason}.` : null;
}
