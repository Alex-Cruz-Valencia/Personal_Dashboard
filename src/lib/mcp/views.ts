/**
 * What each MCP tool returns, shaped from the same data the page renders. Pure, so tests pin the
 * shapes. Rules the page follows hold here too: a slice that isn't live is never shown as if it
 * were yours (sample rows are dropped and the reason is given instead), and text other people
 * wrote is marked as data.
 */

import { buildAttention, freeSpans, upNext } from "../attention";
import { formatHour } from "../format";
import { dayOffset, type TrainingData } from "../health";
import { overallProgress } from "../health-progress";
import { TRAINING_DAYS_PER_WEEK, workoutSchedule } from "../health-schedule";
import { attachTriage, channelLabel, fromReplies, sortMessages, type Channel } from "../messages";
import { tomorrowGlance } from "../tomorrow-glance";
import type { SourceIssue } from "../source-issues";
import { THIRD_PARTY_NOTE } from "./note";
import { pickDoNext } from "./focus";
import { resolveHighlight } from "../highlight";
import type { AgendaEvent, ClarifyItem, DashboardData, Project, SliceSource, Task, WeekDay } from "../types";

export { THIRD_PARTY_NOTE } from "./note";

const t = (h: number) => formatHour(h, false);
const span = (a: number, b: number) => `${t(a)}–${t(b)}`;

/** Why a slice is missing, in the page's own words. */
function sourceNote(source: SliceSource, what: string, data: DashboardData): string | null {
  if (source === "live") return null;
  if (source === "off") return `${what}: not connected on this dashboard.`;
  const issue = data.issues.find((i) => i.what.toLowerCase().startsWith(what.toLowerCase()));
  return `${what}: couldn't be read${issue ? ` (${issue.reason})` : ""}. Nothing shown rather than sample data.`;
}

function event(e: AgendaEvent) {
  return {
    time: e.allDay ? "all day" : span(e.start, e.end),
    name: e.name,
    ...(e.where ? { where: e.where } : {}),
    ...(e.free ? { free: true } : {}),
    ...(e.response === "needsAction" ? { unanswered: true } : {}),
    ...(e.meetingLink ? { meetingLink: e.meetingLink } : {}),
  };
}

const PRIORITY_NAME = { 1: "P1", 2: "P2", 3: "P3", 4: "P4" } as const;

function task(x: Task) {
  return {
    ...(x.id ? { id: x.id } : {}),
    name: x.name,
    ...(x.todoistPriority ? { priority: PRIORITY_NAME[x.todoistPriority] } : {}),
    project: x.section ? `${x.meta} / ${x.section}` : x.meta,
    ...(x.dueHour !== null ? { time: t(x.dueHour) } : {}),
    ...(x.dueDate ? { dueDate: x.dueDate } : {}),
    ...(x.overdueDays ? { overdueDays: x.overdueDays } : {}),
    ...(x.deadline ? { deadline: x.deadline } : {}),
    ...(x.isRecurring && x.recurrence ? { repeats: x.recurrence } : {}),
  };
}

const notes = (...n: (string | null)[]) => n.filter((x): x is string => x !== null);

export function todayView(data: DashboardData, windDown: number) {
  const calLive = data.sources.calendar === "live";
  const tasksLive = data.sources.tasks === "live";
  const now = data.today.nowHour;
  const agenda = calLive ? [...data.agenda].sort((a, b) => a.start - b.start) : [];
  const ok = new Set(data.okConflicts);
  const flags = buildAttention({ agenda, tasks: [], replies: [], nowHour: now, todayIso: data.today.iso })
    .filter((i) => (i.kind === "conflict" || i.kind === "tight") && !(i.okKey && ok.has(i.okKey)))
    .map((i) => ({ kind: i.kind, title: i.title, detail: i.detail }));
  const next = calLive ? upNext(agenda, now) : null;
  const w = data.weather;
  const free = calLive ? freeSpans(agenda, Math.max(now, data.arc.from), Math.min(data.arc.to, windDown), 30) : [];
  // The one thing picked for today; without one, the rule-based pick and why (only before wind-down).
  const picked = tasksLive ? resolveHighlight(data.highlights?.today ?? null, data.tasks) : null;
  const nextUp = tasksLive && !picked && now < windDown ? pickDoNext(data.tasks, data.today.iso, now, free[0] ?? null) : null;
  return {
    date: data.today.iso,
    now: t(now),
    timezone: data.today.timezone,
    dayNote: data.dayNote,
    weather:
      data.sources.weather === "live"
        ? {
            place: w.place,
            now: `${w.tempNow}°F, ${w.condition}`,
            ...(w.high !== undefined && w.low !== undefined ? { highLow: `${w.high}° / ${w.low}°` } : {}),
            ...(w.rainWindow ? { rain: `${w.rainWindow.chance}% from ${span(w.rainWindow.start, w.rainWindow.end)}` } : {}),
            sunset: t(w.sunset),
          }
        : null,
    next: next ? `${next.mode === "now" ? "Now" : "Next"}: ${next.name} (${next.minutes} min ${next.mode === "now" ? "left" : "away"})` : null,
    events: agenda.filter((e) => !e.allDay).map(event),
    allDay: calLive ? data.allDay.map((e) => e.name) : [],
    // Conflicts and back-to-backs still ahead; ones marked "It's fine" on any device are left out.
    calendarFlags: flags,
    freeTime: free.map((s) => `${span(s.start, s.end)} (${s.minutes} min)`),
    highlight: picked
      ? { ...(picked.task ? task(picked.task) : { id: picked.highlight.taskId, name: picked.highlight.name }), onTodaysList: Boolean(picked.task) }
      : null,
    nextUp: nextUp ? { ...task(nextUp.task), why: nextUp.reason } : null,
    tasks: tasksLive ? data.tasks.map(task) : [],
    notes: notes(
      sourceNote(data.sources.calendar, "Today's calendar", data),
      sourceNote(data.sources.tasks, "Today's tasks", data),
      sourceNote(data.sources.weather, "Weather", data),
      picked ? "highlight: the one thing the user picked for today (Day review or task menu). Not on today's list means done or moved." : null,
      nextUp ? "nextUp: no one thing is picked, so this is the page's Do next: the top of get_focus's ranking (focusNext), and why. A suggestion only: nothing is booked." : null,
      THIRD_PARTY_NOTE,
    ),
  };
}

export function messagesView(data: DashboardData, opts: { channel?: Channel; limit?: number } = {}) {
  const emailLive = data.sources.email === "live";
  const all = sortMessages(attachTriage([...data.messages, ...(emailLive ? fromReplies(data.replies) : [])], data.triage));
  const picked = (opts.channel ? all.filter((m) => m.channel === opts.channel) : all).slice(0, opts.limit ?? 25);
  return {
    count: picked.length,
    messages: picked.map((m) => ({
      key: m.key,
      channel: channelLabel(m.channel),
      from: m.from,
      where: m.where,
      text: m.text,
      age: m.age,
      urgency: (["", "high", "medium", "low"] as const)[m.urgency] || "low",
      ...(m.suggestion
        ? {
            ai: {
              ...(m.suggestion.summary ? { summary: m.suggestion.summary } : {}),
              ...(m.suggestion.action !== "leave" ? { suggests: m.suggestion.action, reason: m.suggestion.reason } : {}),
            },
          }
        : {}),
      ...(m.url ? { url: m.url } : {}),
    })),
    waitingOnOthers: emailLive
      ? data.waiting.map((w) => ({
          to: w.to,
          subject: w.subject,
          days: w.days,
          url: w.url,
          ...(data.nudges[w.id] ? { ai: data.nudges[w.id].action === "nudge" ? "worth a follow-up" : "fine to let go" } : {}),
        }))
      : [],
    notes: notes(
      sourceNote(data.sources.email, "Personal mail", data),
      data.comms ? null : "Slack, work and school mail: Composio isn't connected on this dashboard.",
      ...data.issues.filter((i) => i.service === "composio").map((i) => `${i.what}: couldn't be read (${i.reason}).`),
      THIRD_PARTY_NOTE,
    ),
  };
}

function day(d: WeekDay) {
  return {
    date: d.iso,
    day: d.name,
    ...(d.bookedHours !== null ? { bookedHours: Math.round(d.bookedHours * 10) / 10 } : {}),
    ...(d.tasksDue !== null ? { tasksDue: d.tasksDue } : {}),
    heavy: d.heavy,
    events: [...(d.events ?? [])].sort((a, b) => a.start - b.start).map(event),
    tasks: (d.tasks ?? []).map((x) => (x.dueHour !== null ? `${t(x.dueHour)} ${x.name}` : x.name)),
  };
}

export function weekView(data: DashboardData) {
  if (!data.week) return { days: [], notes: ["Neither the calendar nor Todoist is connected, so there's no week to show."] };
  return {
    days: data.week.map(day),
    notes: [`"heavy" means booked hours plus 30 minutes per task due reach 6 hours.`, THIRD_PARTY_NOTE],
  };
}

export function tomorrowView(data: DashboardData) {
  const tomorrow = data.week?.find((d) => d.iso > data.today.iso) ?? null;
  return {
    date: tomorrow?.iso ?? dayOffset(data.today.iso, 1),
    glance: tomorrowGlance(tomorrow, data.sources.weather === "live" ? data.weather.tomorrow : undefined, false).map((l) => `${l.label}: ${l.text}`),
    ...(tomorrow ? { day: day(tomorrow) } : {}),
    notes: tomorrow ? [THIRD_PARTY_NOTE] : ["Tomorrow's calendar and tasks couldn't be read."],
  };
}

export function healthView(training: TrainingData, today: string) {
  if (training.source === "sample") return { source: "off", notes: ["Hevy isn't connected on this dashboard."] };
  if (training.source === "unavailable") return { source: "unavailable", notes: [training.message ?? "Hevy couldn't be read."] };
  const schedule = workoutSchedule(today, training.routines);
  const week = new Set(training.workouts.filter((w) => w.date && w.date > dayOffset(today, -7) && w.date <= today).map((w) => w.date));
  const progress = overallProgress(training.lifts, today, 12);
  const unit = training.weightUnit;
  return {
    source: training.source,
    syncedAt: training.syncedAt,
    today: {
      weekday: schedule.weekday,
      restDay: schedule.restDay,
      // Only a saved Hevy routine whose name carries today's weekday counts as planned.
      plannedRoutines: schedule.routines.map((r) => r.name),
      completed: training.workouts.filter((w) => w.date === today).map((w) => `${w.title} (${w.minutes} min)`),
    },
    last7Days: { trainingDays: week.size, target: TRAINING_DAYS_PER_WEEK },
    recentSessions: training.workouts.slice(0, 5).map((w) => ({
      date: w.date,
      title: w.title,
      minutes: w.minutes,
      exercises: w.exercises.map((e) => e.name),
    })),
    strength12Weeks: {
      medianChangePercent: progress.median === null ? null : Math.round(progress.median * 10) / 10,
      improving: progress.improving,
      steady: progress.steady,
      declining: progress.declining,
      // Exercises logged only once at a given rep count can't be compared yet.
      notComparable: progress.unpaired,
      lifts: progress.rows.slice(0, 8).map((r) => ({
        exercise: r.series.name,
        ...(r.series.reps !== null ? { reps: r.series.reps } : {}),
        from: r.series.metric === "load" ? `${r.first} ${unit}` : `${r.first} reps`,
        to: r.series.metric === "load" ? `${r.last} ${unit}` : `${r.last} reps`,
        changePercent: Math.round(r.percent * 10) / 10,
      })),
    },
    notes: notes(
      training.message,
      "Sleep, energy, water and nutrition goals are saved in the browser only, so they aren't available here.",
    ),
  };
}

/* ---------- Saturday batch: the Clarify queue ---------- */

const SOURCE_NAME = { work: "work email", school: "school email" } as const;
const clipTo = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** How Claude is asked to propose, so a chat's proposals match what Clarify can apply. */
export const CLARIFY_HOW =
  "For each item propose: what it is (task, event, reply, waiting, someday, file, done or trash; work and school email only task, event or done; a Notion note task, event, file (keep it in Notion with a type), done or trash), the next physical action as a short imperative title, and a project from `projects` when it clearly fits. Ask about an item rather than guess when the outcome would change. These are proposals only: the user applies them in the dashboard's Clarify, which validates every field.";

/**
 * Everything waiting to be clarified, oldest pressing first, for a weekly review in chat. Ids let a
 * write tool act on a task when writes are on; email ids are only for reference.
 */
export function clarifyQueueView(items: ClarifyItem[], projects: Project[], issues: SourceIssue[], now: number, limit = 40) {
  const count = { inbox: 0, email: 0, work: 0, school: 0, notion: 0 };
  for (const i of items) count[i.kind === "task" ? "inbox" : i.kind === "note" ? "notion" : (i.account ?? "email")]++;
  return {
    total: items.length,
    count,
    items: items.slice(0, limit).map((i, n) => ({
      n: n + 1,
      source: i.kind === "task" ? "todoist inbox" : i.kind === "note" ? "notion in-tray" : i.account ? SOURCE_NAME[i.account] : "personal email",
      id: i.id,
      daysOld: Math.max(0, Math.floor((now - i.addedAt) / 86_400_000)),
      title: i.title,
      ...(i.from ? { from: i.from } : {}),
      ...(i.detail ? { text: clipTo(i.detail.replace(/\s+/g, " ").trim(), 400) } : {}),
      ...(i.priority && i.priority < 4 ? { priority: PRIORITY_NAME[i.priority] } : {}),
      ...(i.dueDate ? { dueDate: i.dueDate } : {}),
    })),
    projects: projects.filter((p) => !p.inbox).map((p) => p.name),
    how: CLARIFY_HOW,
    notes: notes(
      items.length > limit ? `Showing the first ${limit} of ${items.length}.` : null,
      ...issues.map((x) => `${x.what}: couldn't be read (${x.reason}).`),
      items.some((i) => i.kind === "email") ? THIRD_PARTY_NOTE : null,
    ),
  };
}
