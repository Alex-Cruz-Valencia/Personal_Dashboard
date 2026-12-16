import { PageBack } from "../PageBack";
import { healthDate } from "@/lib/health";
import type { HealthPrivateSummary } from "@/lib/privacy";

/**
 * Health in privacy mode: counts only. No workout names, lifts, loads, meals, nutrition numbers or
 * check-ins; the full view's data never reaches the browser (see `app/health/page.tsx`).
 */
export function HealthPrivate({ today, summary }: { today: string; summary: HealthPrivateSummary }) {
  const last =
    summary.lastSessionDaysAgo === null
      ? "None logged yet"
      : summary.lastSessionDaysAgo === 0
        ? "Today"
        : summary.lastSessionDaysAgo === 1
          ? "Yesterday"
          : `${summary.lastSessionDaysAgo} days ago`;
  return (
    <main className="health" id="health-main">
      <header className="health-titlebar">
        <div>
          <PageBack />
          <h1>Health</h1>
          <p>{healthDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
      </header>
      <section className="card health-private" aria-label="Health at a glance">
        <div>
          <span className="health-stat-label">Training days, last 7</span>
          <strong>{summary.trainingDays}</strong>
        </div>
        <div>
          <span className="health-stat-label">Last session</span>
          <strong>{last}</strong>
        </div>
        <div>
          <span className="health-stat-label">Meals logged today</span>
          <strong>{summary.mealsToday ?? "—"}</strong>
        </div>
      </section>
      <p className="health-muted">
        {summary.sample ? "Sample training data. " : ""}Details are hidden while privacy mode is on.
      </p>
    </main>
  );
}
