import { setupLink, type GoogleErrorHelp } from "@/lib/google/sign-in-help";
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
          {g.fix.guide ? <Guide href={g.fix.guide} /> : null}
        </>
      ) : null}
    </li>
  );
}

function Guide({ href, label = "Why?" }: { href: string; label?: string }) {
  return (
    <>
      {" · "}
      <a className="source-notice__link" href={href} target="_blank" rel="noreferrer">
        {label}
      </a>
    </>
  );
}

/**
 * Names every read that failed this render: the service, the cause, what's missing, and the
 * fix. Nothing on the page fails quietly; this is where it says so. Also the one quiet line
 * before something breaks: Google's Testing-mode sign-in ending within a day. Renders nothing
 * when every configured source answered and nothing is about to end.
 */
export function SourceNotice({ issues, connectError = null, googleEnding = null }: { issues: SourceIssue[]; connectError?: GoogleErrorHelp | null; googleEnding?: string | null }) {
  const groups = groupIssues(issues);
  // A dead sign-in already says Reconnect; the warning only matters while it still works.
  const ending = googleEnding && !groups.some((g) => g.service === "google" && g.kind === "auth") ? googleEnding : null;
  if (!connectError && !groups.length && !ending) return null;
  const urgent = Boolean(connectError) || groups.some((g) => g.kind === "auth" || g.kind === "error");
  return (
    <section
      className={`source-notice${urgent ? " source-notice--urgent" : ""}`}
      role={urgent ? "alert" : "status"}
      aria-label={groups.length || connectError ? "Something isn't loading" : "Heads up"}
    >
      <ul className="source-notice__list">
        {connectError ? (
          <li className="source-notice__item">
            <strong>Couldn&apos;t connect Google: {connectError.reason}.</strong> {connectError.fix}{" "}
            <a className="source-notice__link" href="/api/auth/google">
              Try again
            </a>
            <Guide href={connectError.guide} label="Setup guide" />
          </li>
        ) : null}
        {groups.map((g) => (
          <Line key={`${g.service}|${g.reason}`} g={g} />
        ))}
        {ending ? (
          <li className="source-notice__item source-notice__item--soon">
            {ending} ·{" "}
            <a className="source-notice__link" href="/api/auth/google">
              Reconnect
            </a>
            <Guide href={setupLink("expiry")} />
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/** The one-line reason a card shows in place of its content, e.g. for the task card. */
export function cardError(issues: SourceIssue[], what: string): string | null {
  const i = issues.find((x) => x.what === what);
  return i ? `${i.reason}.` : null;
}
