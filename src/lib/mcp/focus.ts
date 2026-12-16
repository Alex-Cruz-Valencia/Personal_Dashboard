/**
 * "What should I do next?" for the MCP's `get_focus`: today's tasks ranked with the reasons, the next
 * free stretch and what fits in it, a recommended action for each calendar conflict, and the messages
 * that most need an answer. Pure and deterministic, so Claude gets the same ranking every time and can
 * explain it. A suggestion only: it never writes, and never books time (no calendar blocks).
 */

import { buildAttention, freeSpans, upNext } from "../attention";
import { formatHour } from "../format";
import { attachTriage, channelLabel, fromReplies, sortByUrgency } from "../messages";
import type { AgendaEvent, DashboardData, Task } from "../types";
import { THIRD_PARTY_NOTE } from "./note";

const t = (h: number) => formatHour(h, false);
/** A task with no planned time is counted as half an hour. */
export const DEFAULT_TASK_MINUTES = 30;

export interface RankedTask {
  id?: string;
  name: string;
  project: string;
  minutes: number;
  score: number;
  why: string[];
}

function priorityOf(x: Task): 1 | 2 | 3 | 4 {
  if (x.todoistPriority) return x.todoistPriority;
  return x.priority === 1 ? 1 : x.priority === 2 ? 3 : 4;
}

/** Higher first. Overdue beats a deadline beats a time coming up beats priority alone. */
export function rankTasks(tasks: Task[], todayIso: string, nowHour: number): RankedTask[] {
  const tomorrow = new Date(`${todayIso}T12:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowIso = tomorrow.toISOString().slice(0, 10);
  return tasks
    .map((x) => {
      let score = 0;
      const why: string[] = [];
      if (x.overdueDays) {
        score += 100 + Math.min(x.overdueDays, 30);
        why.push(`overdue ${x.overdueDays} day${x.overdueDays === 1 ? "" : "s"}`);
      }
      if (x.deadline && x.deadline <= todayIso) {
        score += 90;
        why.push(x.deadline < todayIso ? "deadline passed" : "deadline today");
      } else if (x.deadline === tomorrowIso) {
        score += 70;
        why.push("deadline tomorrow");
      }
      if (x.dueHour !== null) {
        if (x.dueHour < nowHour) {
          score += 85;
          why.push(`was due at ${t(x.dueHour)}`);
        } else if (x.dueHour - nowHour <= 3) {
          score += 80;
          why.push(`due at ${t(x.dueHour)}`);
        } else {
          score += 10;
          why.push(`due at ${t(x.dueHour)}`);
        }
      }
      const p = priorityOf(x);
      score += { 1: 60, 2: 40, 3: 20, 4: 0 }[p];
      if (p < 4) why.push(`P${p}`);
      if (x.isRecurring) score -= 5;
      return {
        ...(x.id ? { id: x.id } : {}),
        name: x.name,
        project: x.section ? `${x.meta} / ${x.section}` : x.meta,
        minutes: x.durationMinutes ?? DEFAULT_TASK_MINUTES,
        score,
        why: why.length ? why : ["due today"],
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** A free stretch on today's calendar, in decimal hours. */
export interface Gap {
  start: number;
  minutes: number;
}

/** A stretch longer than this is just a free afternoon, not a gap worth naming. */
export const MAX_NAMED_GAP = 180;

const gapSize = (m: number) => (m < 60 ? `${m}-min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

/** "overdue 2 days" → "Overdue 2 days"; a bare "P1" reads as "Priority 1". */
const sentence = (why: string) => (/^P\d$/.test(why) ? `Priority ${why.slice(1)}` : why[0].toUpperCase() + why.slice(1));

/**
 * Why a task is the one to do next, in a few words: its strongest reason from `rankTasks`, then
 * whether it fits the next free stretch ("Deadline today · fits the 45-min gap"). The gap is
 * only ever named, never booked.
 */
export function nextUpReason(task: Task, todayIso: string, nowHour: number, gap: Gap | null = null, use24 = false): string {
  const [ranked] = rankTasks([task], todayIso, nowHour);
  const parts = [sentence(ranked.why[0])];
  if (gap && ranked.minutes <= gap.minutes && gap.minutes <= MAX_NAMED_GAP) {
    // A gap that starts later says when; the one you're in doesn't need to.
    const later = gap.start - nowHour > 1 / 60;
    parts.push(`fits the ${gapSize(gap.minutes)} gap${later ? ` at ${formatHour(gap.start, use24)}` : ""}`);
  }
  return parts.join(" · ");
}

/** The single "Next up" task when no Highlight is picked: the top of `rankTasks`, with its reason. */
export function pickNextUp(tasks: Task[], todayIso: string, nowHour: number, gap: Gap | null = null, use24 = false): { task: Task; reason: string } | null {
  const withId = tasks.filter((x) => x.id);
  const [top] = rankTasks(withId, todayIso, nowHour);
  const task = top && withId.find((x) => x.id === top.id);
  return task ? { task, reason: nextUpReason(task, todayIso, nowHour, gap, use24) } : null;
}

/** The highest-ranked tasks that fit, in order, within `minutes`. Skips one too long and keeps looking. */
export function fitInto(ranked: RankedTask[], minutes: number): RankedTask[] {
  const out: RankedTask[] = [];
  let left = minutes;
  for (const r of ranked) {
    if (r.minutes <= left) {
      out.push(r);
      left -= r.minutes;
    }
  }
  return out;
}

function recommend(kind: "conflict" | "tight", events: AgendaEvent[] | undefined): string {
  const [a, b] = events ?? [];
  if (!a || !b) return kind === "conflict" ? "Pick one and decline or move the other." : "Plan to leave the first a few minutes early.";
  if (kind === "conflict") {
    return `Choose one: ${b.name} starts at ${t(b.start)} while ${a.name} runs until ${t(a.end)}. Decline or move the one that matters less, or join ${b.name} late.`;
  }
  return `Back to back: wrap up ${a.name} a few minutes early so you reach ${b.name} at ${t(b.start)}.`;
}

export function focusView(data: DashboardData, windDown: number) {
  const now = data.today.nowHour;
  const calLive = data.sources.calendar === "live";
  const tasksLive = data.sources.tasks === "live";
  const agenda = calLive ? data.agenda : [];
  const ranked = tasksLive ? rankTasks(data.tasks, data.today.iso, now) : [];
  const evening = now >= windDown;

  const free = calLive && !evening ? freeSpans(agenda, Math.max(now, data.arc.from), Math.min(data.arc.to, windDown), 15)[0] ?? null : null;
  const next = calLive ? upNext(agenda, now) : null;
  const ok = new Set(data.okConflicts);
  const flags = buildAttention({ agenda, tasks: [], replies: [], nowHour: now, todayIso: data.today.iso })
    .filter((i) => (i.kind === "conflict" || i.kind === "tight") && !(i.okKey && ok.has(i.okKey)))
    .map((i) => ({ kind: i.kind, title: i.title, recommended: recommend(i.kind as "conflict" | "tight", i.events) }));

  const emailLive = data.sources.email === "live";
  const messages = sortByUrgency(attachTriage([...data.messages, ...(emailLive ? fromReplies(data.replies) : [])], data.triage))
    .filter((m) => m.urgency === 1 || m.suggestion?.action === "reply" || m.suggestion?.action === "task")
    .slice(0, 3)
    .map((m) => ({
      key: m.key,
      channel: channelLabel(m.channel),
      from: m.from,
      where: m.where,
      ...(m.suggestion?.summary ? { summary: m.suggestion.summary } : {}),
      ...(m.suggestion && m.suggestion.action !== "leave" ? { suggests: m.suggestion.action } : {}),
    }));

  const strip = (r: RankedTask) => ({ ...(r.id ? { id: r.id } : {}), name: r.name, project: r.project, minutes: r.minutes, why: r.why });
  return {
    now: t(now),
    ...(evening ? { windDown: `It's past wind-down (${t(windDown)}). Anything below is for tomorrow.` } : {}),
    commitment: next ? `${next.mode === "now" ? "Now" : "Next"}: ${next.name} (${next.minutes} min ${next.mode === "now" ? "left" : "away"})` : null,
    nextFreeTime: free ? { from: t(free.start), until: t(free.end), minutes: free.minutes } : null,
    focusNext: ranked.slice(0, 5).map(strip),
    fitsInNextFreeTime: free ? fitInto(ranked, free.minutes).map((r) => `${r.name} (${r.minutes} min)`) : [],
    calendarFlags: flags,
    answerSoon: messages,
    notes: [
      ...(tasksLive ? [] : ["Today's tasks couldn't be read, so there's no ranking."]),
      ...(calLive ? [] : ["Today's calendar couldn't be read, so free time is unknown."]),
      `Ranking: overdue, then deadlines, then a due time within 3 hours, then priority. Tasks with no planned time count as ${DEFAULT_TASK_MINUTES} min.`,
      "A suggestion only: nothing is booked on the calendar.",
      THIRD_PARTY_NOTE,
    ],
  };
}
