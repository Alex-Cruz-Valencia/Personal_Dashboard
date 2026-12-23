import { blankSuggestion, type ClarifyAnswer, type ClarifySuggestion, type NoteChoices, type WritableCalendar } from "@/lib/llm/clarify-parse";
import type { ClarifyItem, Project, Section } from "@/lib/types";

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

export const SAMPLE_SECTIONS: Section[] = [
  { id: "sample-home-errands", name: "Errands", projectId: "sample-home" },
  { id: "sample-home-admin", name: "Admin", projectId: "sample-home" },
  { id: "sample-school-lab", name: "Lab", projectId: "sample-school" },
];
export const SAMPLE_LABELS = ["computer", "phone", "errand"];
export const SAMPLE_CALENDARS: WritableCalendar[] = [
  { id: "primary", label: "Personal" },
  { id: "sample-lab-calendar", label: "Lab" },
];

/** The Notion in-tray's sample types and projects. Note ids are uuid-shaped, as Notion's are. */
export const SAMPLE_NOTE_CHOICES: NoteChoices = {
  types: ["Class", "Meeting", "Draft", "Idea", "Reference"],
  projects: [
    { id: "00000000-0000-4000-8000-0000000000a1", name: "Evergreen" },
    { id: "00000000-0000-4000-8000-0000000000a2", name: "Internship prep" },
  ],
};
const NOTE_IDEA = "00000000-0000-4000-8000-000000000001";
const NOTE_CALL = "00000000-0000-4000-8000-000000000002";

const SAMPLE_NOTE_BODIES: Record<string, string> = {
  [NOTE_IDEA]: "What if the onboarding checklist lived in the app itself?\n- show it on first login\n- tick items off as people do them\n- hide once everything is done",
  [NOTE_CALL]: "call the dentist about the crown, they close at 5 on Fridays",
};
export const sampleNoteBody = (id: string) => SAMPLE_NOTE_BODIES[id] ?? "";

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
    { kind: "task", id: "sample-t3", title: "passport renewal??", addedAt: now - 6 * DAY, priority: 4 },
    { kind: "task", id: "sample-t4", title: "landlord radiator", addedAt: now - 4 * DAY, priority: 4 },
    {
      kind: "email",
      id: "sample-e2",
      messageId: "sample-m2",
      title: "Your order has shipped",
      from: "Bookshop",
      detail: "Good news: your order is on its way and should arrive Tuesday. No action needed.",
      addedAt: now - 1 * DAY,
    },
    {
      kind: "email",
      account: "school",
      id: "sample-s1",
      messageId: "sample-sm1",
      title: "Problem set 6 posted",
      from: "Prof. Okafor",
      detail: "Problem set 6 is up on Canvas. It's due next Wednesday at 11:59pm. Office hours move to Thursday this week.",
      addedAt: now - 2 * DAY,
      url: "https://mail.google.com/mail/u/0/#inbox/sample-s1",
    },
    { kind: "note", id: NOTE_IDEA, title: "onboarding checklist idea", addedAt: now - 5 * DAY, url: "https://www.notion.so/" },
    { kind: "note", id: NOTE_CALL, title: "dentist", addedAt: now - 1 * DAY, url: "https://www.notion.so/" },
  ];
}

export const sampleBody = (messageId: string) => sampleClarifyItems().find((i) => i.messageId === messageId)?.detail ?? "";

/** "YYYY-MM-DD" a few days after today, for the sample's dates. */
function plusDays(todayIso: string, days: number): string {
  const d = new Date(`${todayIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The canned answer for one sample item, taking any answers given so far into account. */
export function sampleSuggestion(id: string, answers: ClarifyAnswer[], todayIso: string): ClarifySuggestion | null {
  const make = (over: Parameters<typeof blankSuggestion>[1]) => blankSuggestion(id, over);
  if (id === "sample-t1") {
    const said = answers.at(-1)?.a.toLowerCase() ?? "";
    const project = SAMPLE_PROJECTS.find((p) => !p.inbox && said.includes(p.name.toLowerCase()));
    if (!answers.length || (!project && answers.length < 3)) {
      return make({
        outcome: "task",
        title: "Send Evie the budget numbers",
        reason: "a next step, but the project isn't clear",
        ask: { question: answers.length ? "Which of your projects is that?" : "Which project is Evie's budget for?", choices: ["Evergreen", "School", "Home"] },
      });
    }
    return make({ outcome: "task", title: "Send Evie the budget numbers", projectId: project?.id ?? null, priority: 3, duration: 15, taskLabels: ["computer"], reason: project ? `you said ${project.name}` : "best guess" });
  }
  if (id === "sample-e1") {
    return make({
      outcome: "event",
      title: "Lab meeting",
      taskTitle: "Bring the draft figures to Thursday's lab meeting",
      keyLine: "Can you bring the draft figures?",
      date: plusDays(todayIso, 4),
      start: "15:00",
      end: "16:00",
      calendarId: "sample-lab-calendar",
      reason: "a meeting with a time, and something to bring",
      also: [{ outcome: "task", title: "Finish the draft figures for lab meeting", projectId: "sample-school", date: plusDays(todayIso, 3), start: null, end: null, priority: 2, clash: null }],
    });
  }
  if (id === "sample-t3") {
    return make({
      outcome: "task",
      title: "Fill in the passport renewal form",
      projectId: "sample-home",
      sectionId: "sample-home-admin",
      date: plusDays(todayIso, 2),
      deadline: plusDays(todayIso, 30),
      duration: 45,
      taskLabels: ["computer"],
      priority: 2,
      reason: "a clear next step",
    });
  }
  if (id === "sample-t4") {
    return make({ outcome: "waiting", title: "Hear back about the radiator repair", waiting: { who: "the landlord", followUp: plusDays(todayIso, 3) }, reason: "the landlord has to act first" });
  }
  if (id === "sample-s1")
    return make({ outcome: "task", title: "Do problem set 6", keyLine: "It's due next Wednesday at 11:59pm.", projectId: "sample-school", date: plusDays(todayIso, 4), priority: 2, reason: "due next Wednesday" });
  if (id === NOTE_IDEA) {
    return make({
      outcome: "file",
      title: "Onboarding checklist in the app",
      notion: { type: "Idea", projectId: SAMPLE_NOTE_CHOICES.projects[0].id, projectName: SAMPLE_NOTE_CHOICES.projects[0].name },
      reason: "an idea worth keeping, nothing to do yet",
    });
  }
  if (id === NOTE_CALL)
    return make({ outcome: "task", title: "Call the dentist about the crown", projectId: "sample-home", sectionId: "sample-home-errands", date: todayIso, priority: 2, taskLabels: ["phone"], reason: "they close at 5 on Fridays" });
  if (id === "sample-e2") return make({ outcome: "done", title: "Order shipped", reason: "a notice, nothing to do" });
  if (id === "sample-t2") return make({ outcome: "someday", title: "Look into a new bike light", reason: "an idea with no deadline" });
  return null;
}
