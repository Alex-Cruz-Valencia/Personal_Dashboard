import type { ClarifyAnswer, ClarifySuggestion } from "@/lib/llm/clarify-parse";
import type { ClarifyItem, Project } from "@/lib/types";

/**
 * What Clarify shows in demo mode (nothing configured): a few rough items and canned
 * suggestions, one of which asks a question, so the flow can be tried without any account or model.
 * Nothing here is ever written anywhere; the write routes refuse in demo mode.
 */

export const SAMPLE_PROJECTS: Project[] = [
  { id: "sample-inbox", name: "Inbox", inbox: true },
  { id: "sample-evergreen", name: "Evergreen", color: "#4F725C" },
  { id: "sample-school", name: "School", color: "#8A5A9E" },
  { id: "sample-home", name: "Home", color: "#B8873A" },
  { id: "sample-waiting", name: "Waiting on" },
  { id: "sample-someday", name: "Someday" },
];

const DAY = 86_400_000;

export function sampleClarifyItems(now = Date.now()): ClarifyItem[] {
  return [
    { kind: "task", id: "sample-t1", title: "evie budget thing", addedAt: now - 9 * DAY, priority: 4 },
    {
      kind: "email",
      id: "sample-e1",
      messageId: "sample-m1",
      title: "Lab meeting moved",
      from: "Dana Ruiz",
      detail: "Hi! We're moving this week's lab meeting to Thursday at 3 in the usual room. Can you bring the draft figures?",
      addedAt: now - 3 * DAY,
    },
    { kind: "task", id: "sample-t2", title: "look into a new bike light", addedAt: now - 20 * DAY, priority: 4 },
  ];
}

export const sampleBody = (messageId: string) =>
  messageId === "sample-m1" ? (sampleClarifyItems().find((i) => i.messageId === messageId)?.detail ?? "") : "";

/** "YYYY-MM-DD" a few days after today, for the sample's dates. */
function plusDays(todayIso: string, days: number): string {
  const d = new Date(`${todayIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The canned answer for one sample item, taking any answers given so far into account. */
export function sampleSuggestion(id: string, answers: ClarifyAnswer[], todayIso: string): ClarifySuggestion | null {
  const base = { id, projectId: null, date: null, start: null, end: null, priority: 4 as const, label: null, ask: null };
  if (id === "sample-t1") {
    const said = answers.at(-1)?.a.toLowerCase() ?? "";
    const project = SAMPLE_PROJECTS.find((p) => !p.inbox && said.includes(p.name.toLowerCase()));
    if (!answers.length || (!project && answers.length < 3)) {
      return {
        ...base,
        outcome: "task",
        title: "Send Evie the budget numbers",
        reason: "a next step, but the project isn't clear",
        ask: { question: answers.length ? "Which of your projects is that?" : "Which project is Evie's budget for?", choices: ["Evergreen", "School", "Home"] },
      };
    }
    return { ...base, outcome: "task", title: "Send Evie the budget numbers", projectId: project?.id ?? null, priority: 3, reason: project ? `you said ${project.name}` : "best guess" };
  }
  if (id === "sample-e1") {
    return { ...base, outcome: "event", title: "Lab meeting", date: plusDays(todayIso, 4), start: "15:00", end: "16:00", reason: "a meeting with a time" };
  }
  if (id === "sample-t2") {
    return { ...base, outcome: "someday", title: "Look into a new bike light", reason: "an idea with no deadline" };
  }
  return null;
}
