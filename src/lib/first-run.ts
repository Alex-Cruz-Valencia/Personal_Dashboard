import type { SourceRow } from "./connection-rows";

/**
 * Settings → Connections, "Get started": the four steps that turn the demo into your own day, in the
 * order the setup guide takes them. Each is done when it's actually working, not just configured.
 * The strip hides once all four are done.
 */
export const SETUP_GUIDE = "https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/blob/main/docs/SETUP.md";

export interface FirstRunStep {
  id: "storage" | "weather" | "google" | "todoist";
  label: string;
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
      done: input.storage === "redis",
      todo: "Sign-ins can't be saved on this host without it",
      href: anchor("3-redis-storage-hosted-only"),
    });
  }
  steps.push(
    { id: "weather", label: "Turn on weather", done: ok(input.rows, "weather"), todo: "No key needed", href: anchor("4-weather") },
    {
      id: "google",
      label: "Connect Google",
      done: input.google === "connected",
      todo: input.google === "connect" || input.google === "reconnect" ? "Set up; sign in with Connect Google below" : "Needs a Google Cloud project",
      href: anchor("5-google-calendar-and-gmail"),
    },
    { id: "todoist", label: "Add Todoist", done: ok(input.rows, "todoist"), todo: "One API token", href: anchor("6-todoist") },
  );
  return steps;
}

/** Show the strip only while something is left, and never in a hosted demo that can't be set up. */
export function showFirstRun(steps: readonly FirstRunStep[]): boolean {
  return steps.some((s) => !s.done);
}
