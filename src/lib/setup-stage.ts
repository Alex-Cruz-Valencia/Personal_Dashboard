import type { SourceStatus } from "./types";

/**
 * What My day shows at each stage of setting the dashboard up. A service that isn't set up on the
 * deployment ("off") gets no card at all, never sample rows that look like yours; the setup hint
 * names what's missing and links to Settings → Connections. The demo (nothing set up anywhere)
 * keeps every card, filled with sample data, under a banner that says so.
 */
export type DemoKind = "local" | "hosted";

export interface Stage {
  calendar: boolean;
  tasks: boolean;
  /** Names of the main cards that aren't set up, for the hint. Empty in the demo. */
  missing: string[];
}

export function setupStage(sources: Pick<SourceStatus, "calendar" | "tasks">, demo: DemoKind | null): Stage {
  if (demo) return { calendar: true, tasks: true, missing: [] };
  const calendar = sources.calendar !== "off";
  const tasks = sources.tasks !== "off";
  const missing = [calendar ? null : "A calendar", tasks ? null : "Todoist"].filter((m): m is string => m !== null);
  return { calendar, tasks, missing };
}

/** "A calendar isn't connected yet" (Google or a calendar link) / "A calendar and Todoist aren't connected yet". */
export function missingLine(missing: string[]): string | null {
  if (!missing.length) return null;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
  return `${list} ${missing.length === 1 ? "isn't" : "aren't"} connected yet.`;
}
