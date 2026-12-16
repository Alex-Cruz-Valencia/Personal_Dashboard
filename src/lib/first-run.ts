import type { SourceRow } from "./connection-rows";

/**
 * Settings → Connections, "Get started": the steps that turn the demo into your own day, fastest
 * first, each with an honest time estimate, in the same order as the setup guide. Each is done when
 * it's actually working, not just configured. Your calendar counts as done from either a calendar
 * link (two minutes, read-only) or Google; the full Google sign-in is optional and comes last,
 * since it's the long one. The strip hides once every required step is done.
 */
export const SETUP_GUIDE = "https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/blob/main/docs/SETUP.md";

export interface FirstRunStep {
  id: "storage" | "weather" | "todoist" | "calendar" | "google";
  label: string;
  /** About how long it takes, e.g. "1 min", "~15 min". */
  time: string;
  /** Not needed for the core day; shown, but never counted against "done". */
  optional: boolean;
  done: boolean;
  /** Why it isn't done yet, in a few words. */
  todo: string;
  /** The guide's section for this step. */
  href: string;
}

export interface FirstRunInput {
  rows: readonly Pick<SourceRow, "id" | "state">[];
  google: "unavailable" | "connect" | "connected" | "reconnect";
  storage: "redis" | "file";
  /** On a host whose disk doesn't last between requests (Vercel). */
  hosted: boolean;
}

const ok = (rows: FirstRunInput["rows"], id: string) => rows.some((r) => r.id === id && (r.state === "working" || r.state === "ready"));
const anchor = (a: string) => `${SETUP_GUIDE}#${a}`;

export function firstRunSteps(input: FirstRunInput): FirstRunStep[] {
  const steps: FirstRunStep[] = [];
  if (input.hosted) {
    steps.push({
      id: "storage",
      label: "Add Redis storage",
      time: "3 min",
      optional: false,
      done: input.storage === "redis",
      todo: "Sign-ins and saved keys need it on this host",
      href: anchor("3-redis-storage-hosted-only"),
    });
  }
  const googleOn = input.google === "connected";
  const link = ok(input.rows, "ical");
  steps.push(
    { id: "weather", label: "Turn on weather", time: "1 min", optional: false, done: ok(input.rows, "weather"), todo: "No key needed", href: anchor("4-weather") },
    { id: "todoist", label: "Add Todoist", time: "2 min", optional: false, done: ok(input.rows, "todoist"), todo: "One API token", href: anchor("5-todoist") },
    {
      id: "calendar",
      label: "Add your calendar",
      time: "2 min",
      optional: false,
      done: link || googleOn,
      todo: "Paste its secret iCal address; read-only",
      href: anchor("6-calendar-link"),
    },
    {
      id: "google",
      label: "Connect Google",
      time: "~15 min",
      optional: true,
      done: googleOn,
      todo:
        input.google === "connect" || input.google === "reconnect"
          ? "Set up; sign in with Connect Google below"
          : "Adds Gmail and editing events; needs a Google Cloud project",
      href: anchor("7-google-calendar-and-gmail"),
    },
  );
  return steps;
}

/** Required steps done, out of how many. */
export function firstRunProgress(steps: readonly FirstRunStep[]): { done: number; total: number } {
  const required = steps.filter((s) => !s.optional);
  return { done: required.filter((s) => s.done).length, total: required.length };
}

/** Show the strip only while a required step is left. */
export function showFirstRun(steps: readonly FirstRunStep[]): boolean {
  return steps.some((s) => !s.optional && !s.done);
}
