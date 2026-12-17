/**
 * One list of messages, from every channel: Slack and three Gmail inboxes. Every inbox email shows,
 * promotional or not, newest first; nothing is curated away (2026-12-10). Pure, so the page and
 * tests share it.
 *
 * The personal inbox comes from the dashboard's own Gmail connection; Slack, work and school
 * from Composio (`lib/composio/`). `previewMessages()` stands in for those with `?comms=preview`
 * when Composio isn't configured.
 */

import type { Reply, TriageSuggestion, Urgency } from "./types";
import type { MessageClass } from "./message-class";
import { screenAiLine, screenSummary } from "./llm/summary-guard";

export type Channel = "slack" | "work" | "school" | "personal";

export const CHANNELS: { id: Channel; label: string; short: string }[] = [
  { id: "slack", label: "Slack", short: "Slack" },
  { id: "work", label: "Work mail", short: "Work" },
  { id: "school", label: "School mail", short: "School" },
  { id: "personal", label: "Personal mail", short: "Personal" },
];

export const channelLabel = (c: Channel) => CHANNELS.find((x) => x.id === c)?.label ?? c;

/** What the row offers, besides the channel's own reply. */
export type MessageAction = "reply" | "task" | "later" | "archive" | "read";

export interface Message {
  /** Unique across channels: `<channel>:<source id>`. */
  key: string;
  channel: Channel;
  /** The source's own id (Gmail message id, Slack ts), for the real actions. */
  sourceId: string;
  /** Email only: the Gmail conversation, so Archive clears all of it, as Gmail's own button does. */
  threadId?: string;
  /** Slack only: the thread's root, when the message is a reply in one (from its permalink). */
  threadTs?: string;
  from: string;
  /** Where it was said: an email subject, "DM", "@you in #design". */
  where: string;
  /** The message itself, a line or two. */
  text: string;
  age: string;
  /** When it arrived (epoch ms), for newest-first order; `age` stands in when a source has none. */
  at?: number;
  urgency: Urgency;
  /**
   * Email only: newsletters, promotions, social and automated mail. Shown like any other row; it
   * only means the background AI triage skips it, to keep model calls in budget.
   */
  bulk?: boolean;
  /**
   * People or Updates (`classifyMessage`, `lib/message-class.ts`): the open card lists People
   * first, then Updates, each with a count. A grouping only; unset reads as People.
   */
  group?: MessageClass;
  /**
   * The AI's read of it, written ahead of time: what it's about and one suggested next step.
   * "leave" means no step to suggest; the summary still shows.
   */
  suggestion?: { action: MessageAction | "leave"; reason: string; summary?: string };
  /** Real messages only: opens it in its own app. */
  url?: string;
  /** Sample data standing in for a channel that isn't connected yet. */
  preview?: boolean;
}

/** Email rows carry Reply, Make task, Archive, Later; Slack rows Reply in Slack, Make task, Mark read, Later. */
export function actionsFor(channel: Channel): MessageAction[] {
  return channel === "slack" ? ["reply", "task", "read", "later"] : ["reply", "task", "archive", "later"];
}

export function actionLabel(channel: Channel, action: MessageAction): string {
  switch (action) {
    case "reply":
      return channel === "slack" ? "Reply in Slack" : "Reply in Gmail";
    case "task":
      return "Make task";
    case "later":
      return "Later";
    case "archive":
      return "Archive";
    case "read":
      return "Mark read";
  }
}

/** The dashboard's existing replies are the personal inbox. */
export function fromReplies(replies: Reply[]): Message[] {
  return replies.flatMap((r) =>
    r.id
      ? [{
          key: `personal:${r.id}`,
          channel: "personal" as const,
          sourceId: r.id,
          ...(r.threadId ? { threadId: r.threadId } : {}),
          from: r.from,
          where: r.subject,
          // The email's own opening lines; the inbox's short label only when Gmail sent none.
          text: r.snippet || r.note,
          age: r.age,
          ...(r.at !== undefined ? { at: r.at } : {}),
          urgency: r.urgency,
          ...(r.bulk ? { bulk: true } : {}),
          ...(r.group ? { group: r.group } : {}),
        }]
      : [],
  );
}

/**
 * Background triage onto rows: the personal inbox by Gmail message id, the other channels by
 * `Message.key`. Triage's actions map onto what each row offers: file and archive become Archive
 * on email and Mark read on Slack, since those are the row's ways to clear it. The AI's lines
 * pass `summary-guard` against the row's own text.
 */
export function attachTriage(messages: Message[], triage: Record<string, TriageSuggestion | null>): Message[] {
  return messages.map((m) => {
    if (m.preview) return m;
    const t = triage[m.channel === "personal" ? m.sourceId : m.key];
    if (!t) return m;
    const clear: MessageAction = m.channel === "slack" ? "read" : "archive";
    const action: MessageAction | "leave" =
      t.action === "reply" || t.action === "task" ? t.action : t.action === "leave" ? "leave" : clear;
    // Checked again against what the row actually shows (C73): stored lines may predate the
    // screen, and a summary that repeats the preview adds nothing.
    const shown = [m.from, m.where, m.text].join("\n");
    const reason = screenAiLine(t.reason, shown);
    const summary = t.summary ? screenSummary(t.summary, shown, `${m.where} ${m.text}`) : "";
    return { ...m, suggestion: { action, reason, ...(summary ? { summary } : {}) } };
  });
}

export interface ChannelCount {
  channel: Channel;
  count: number;
}

/** Per-channel counts in a fixed order; empty channels are left out. */
export function channelCounts(messages: Message[]): ChannelCount[] {
  return CHANNELS.map((c) => ({ channel: c.id, count: messages.filter((m) => m.channel === c.id).length })).filter(
    (c) => c.count > 0,
  );
}


/** The channels Messages read this render (configured, and the read worked), in the fixed order. */
export function readChannels(ok: Partial<Record<Channel, boolean>>): Channel[] {
  return CHANNELS.filter((c) => ok[c.id]).map((c) => c.id);
}

/** The all-clear state in words, for screen readers and the tooltip: which channels are empty. */
export function clearSummary(channels: Channel[]): string {
  const names = CHANNELS.filter((c) => channels.includes(c.id)).map((c) => c.label.toLowerCase().replace(/^slack$/, "Slack"));
  if (!names.length) return "Nothing waiting on you.";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return `Nothing waiting in ${list}.`;
}


/** "25m" → 25, "3h" → 180, "2d" → 2880. Unknown sorts last. */
export function ageMinutes(age: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*([mhdw])/i.exec(age.trim());
  if (!m) return Number.POSITIVE_INFINITY;
  const n = Number(m[1]);
  return n * { m: 1, h: 60, d: 1440, w: 10080 }[m[2].toLowerCase() as "m" | "h" | "d" | "w"];
}

/** How long ago it arrived, in minutes: from `at` when known, else from the `age` label. */
function minutesAgo(m: Message, now: number): number {
  return m.at !== undefined ? Math.max(0, (now - m.at) / 60_000) : ageMinutes(m.age);
}

/** Newest first, like an inbox. Ties (or no time at all) fall back to urgency. */
export function sortMessages(messages: Message[], now = Date.now()): Message[] {
  return [...messages].sort((a, b) => minutesAgo(a, now) - minutesAgo(b, now) || a.urgency - b.urgency);
}

/** Most urgent first, then newest: for picking what to act on (the MCP's focus), not for the list. */
export function sortByUrgency(messages: Message[], now = Date.now()): Message[] {
  return [...messages].sort((a, b) => a.urgency - b.urgency || minutesAgo(a, now) - minutesAgo(b, now));
}

/** Sample Slack, work and school messages for the prototype. Names are made up. */
export function previewMessages(): Message[] {
  const m = (channel: Channel, id: string, rest: Omit<Message, "key" | "channel" | "sourceId" | "preview">): Message => ({
    key: `${channel}:${id}`,
    channel,
    sourceId: id,
    preview: true,
    ...rest,
  });
  return [
    m("slack", "s1", {
      from: "Jordan P.",
      where: "DM",
      text: "Can you review the onboarding flow before standup tomorrow?",
      age: "25m",
      urgency: 1,
      suggestion: { action: "reply", reason: "asks for a review by tomorrow", summary: "Wants the onboarding flow reviewed before standup" },
    }),
    m("slack", "s2", {
      from: "Riley K.",
      where: "@you in #design",
      text: "Which version of the nav did we land on?",
      age: "5h",
      urgency: 2,
      suggestion: { action: "reply", reason: "a quick answer" },
    }),
    m("work", "w1", {
      from: "Sam Lee",
      where: "Client walkthrough",
      text: "Does Thursday 2pm still work for the client walkthrough?",
      age: "3h",
      urgency: 1,
      suggestion: { action: "reply", reason: "yes or no on a time", summary: "Checks Thursday 2pm still works for the client walkthrough" },
    }),
    m("work", "w2", {
      from: "Studio newsletter",
      where: "Weekly digest",
      text: "This week in the studio: three new projects and a recap.",
      age: "2d",
      urgency: 3,
      group: "updates",
      suggestion: { action: "archive", reason: "no reply needed" },
    }),
    m("slack", "s3", {
      from: "Deploy Bot",
      where: "#releases",
      text: "Production deploy finished: 14 changes, all checks passed.",
      age: "4h",
      urgency: 3,
      group: "updates",
    }),
    m("school", "c1", {
      from: "Course staff",
      where: "Problem set 6",
      text: "Reminder that the regrade window closes Friday at 5pm.",
      age: "1d",
      urgency: 2,
      suggestion: { action: "task", reason: "due Friday 5pm" },
    }),
  ];
}

/**
 * What acting on a row says about its AI suggestion, for the learning loop: kept, a correction
 * (suggested vs. done, in the row's own words), or null when there's nothing to judge (no
 * suggestion, a sample row, or "Later", which only puts it off).
 */
export function triageVerdict(
  m: Pick<Message, "channel" | "from" | "where" | "preview" | "suggestion">,
  did: MessageAction,
): { kept: true } | { item: string; suggested: string; chosen: string } | null {
  if (!m.suggestion || m.preview || did === "later") return null;
  if (m.suggestion.action === did) return { kept: true };
  const name = (a: MessageAction | "leave") => (a === "leave" ? "Leave it" : actionLabel(m.channel, a).replace(/ in (Gmail|Slack)$/, ""));
  return {
    item: `${channelLabel(m.channel)} from ${m.from.slice(0, 40)}: ${m.where.replace(/\s+/g, " ").slice(0, 100)}`,
    suggested: name(m.suggestion.action),
    chosen: name(did),
  };
}
