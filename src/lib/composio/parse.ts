/**
 * Turns Composio's Slack and Gmail responses into `Message`s waiting on me. Pure: no fetches,
 * tested directly. Composio returns the provider's own JSON, sometimes under `data_preview`.
 */

import { threadFromPermalink } from "@/lib/full-message";
import { stripInvisible } from "@/lib/google/mail-text";
import type { Channel, Message } from "@/lib/messages";
import { classifyMessage } from "@/lib/message-class";
import type { ClarifyItem, Urgency } from "@/lib/types";

/* ---------- shared ---------- */

/** "18h", "2d", from a moment and now. Same scale as the inbox's ages. */
export function relativeAge(then: Date, now: Date): string {
  const mins = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60000));
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return days < 14 ? `${days}d` : `${Math.round(days / 7)}w`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]);

/** Whitespace-collapsed and cut to a readable length. */
function clip(s: string, max = 240): string {
  const t = s.replace(/[​-‍͏﻿]/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/* ---------- Slack ---------- */

export interface SlackMatch {
  ts: string;
  text: string;
  user?: string;
  username?: string;
  /** Set on a bot's message (an app or integration), as is `subtype: "bot_message"`. */
  bot_id?: string;
  subtype?: string;
  permalink?: string;
  channel: { id: string; name?: string; is_im?: boolean; is_mpim?: boolean };
}

interface SlackSearchData {
  ok?: boolean;
  error?: string;
  messages?: { matches?: SlackMatch[] };
}

/** The matches of one `SLACK_SEARCH_MESSAGES` call. Slack reports some failures as `ok: false` with a 200. */
export function slackMatches(data: unknown): SlackMatch[] {
  const d = data as SlackSearchData & { data_preview?: SlackSearchData };
  if (d.ok === false) throw new Error(`Slack search failed: ${(d.error ?? "unknown").slice(0, 60)}`);
  const matches = d.messages?.matches ?? d.data_preview?.messages?.matches ?? [];
  return matches.filter((m) => m && typeof m.ts === "string" && m.channel?.id);
}

/** Slack markup to plain text: `<@U1>` → @you / @someone, `<url|label>` → label, `<#C1|general>` → #general. */
export function slackText(text: string, selfId?: string): string {
  const plain = text
    .replace(/<@([A-Z0-9_]+)(?:\|([^>]+))?>/g, (_, id: string, name?: string) => (id === selfId ? "@you" : `@${name ?? "someone"}`))
    .replace(/<#[A-Z0-9_]+\|([^>]+)>/g, "#$1")
    .replace(/<!(here|channel|everyone)[^>]*>/g, "@$1")
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "$2")
    .replace(/<(https?:[^>]+)>/g, "$1");
  return clip(decode(plain));
}

/** "aoun.ali" → "Aoun Ali". */
export function slackName(username?: string): string {
  if (!username) return "Someone";
  return username.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const tsNum = (ts: string) => Number(ts);

/**
 * What's waiting on me in Slack: per conversation, the newest message to me (a DM, a group DM, or
 * an @-mention) that is newer than my own last message there. One row per conversation, so a
 * burst of DMs reads as one thing to answer. Threads aren't tracked: a reply in a thread counts
 * as answering the conversation.
 */
export function slackWaiting(input: {
  incoming: SlackMatch[];
  mentions: SlackMatch[];
  outgoing: SlackMatch[];
  selfId?: string;
  now: Date;
}): Message[] {
  const { incoming, mentions, outgoing, selfId, now } = input;
  const lastMine = new Map<string, number>();
  for (const m of outgoing) lastMine.set(m.channel.id, Math.max(lastMine.get(m.channel.id) ?? 0, tsNum(m.ts)));

  const newest = new Map<string, { m: SlackMatch; mention: boolean; count: number }>();
  const consider = (m: SlackMatch, mention: boolean) => {
    if (selfId && m.user === selfId) return;
    if (tsNum(m.ts) <= (lastMine.get(m.channel.id) ?? 0)) return;
    const prev = newest.get(m.channel.id);
    if (prev && prev.m.ts === m.ts) return; // the same message from both searches
    if (!prev || tsNum(m.ts) > tsNum(prev.m.ts)) newest.set(m.channel.id, { m, mention: mention || Boolean(prev?.mention), count: (prev?.count ?? 0) + 1 });
    else prev.count += 1;
  };
  incoming.forEach((m) => consider(m, false));
  mentions.forEach((m) => consider(m, true));

  return [...newest.values()].map(({ m, mention, count }) => {
    const text = slackText(m.text, selfId);
    const dm = m.channel.is_im;
    const where = dm ? "DM" : m.channel.is_mpim ? "Group DM" : mention ? `@you in #${m.channel.name ?? "channel"}` : `#${m.channel.name ?? "channel"}`;
    const urgency: Urgency = /\?/.test(text) || mention ? 1 : 2;
    const threadTs = threadFromPermalink(m.permalink);
    return {
      key: `slack:${m.channel.id}:${m.ts}`,
      channel: "slack" as const,
      sourceId: `${m.channel.id}:${m.ts}`,
      ...(threadTs && threadTs !== m.ts ? { threadTs } : {}),
      from: slackName(m.username),
      where: count > 1 ? `${where} · ${count} new` : where,
      text,
      age: relativeAge(new Date(tsNum(m.ts) * 1000), now),
      at: tsNum(m.ts) * 1000,
      urgency,
      group: classifyMessage({ user: m.user, username: m.username, bot_id: m.bot_id, subtype: m.subtype }, [], "slack"),
      url: m.permalink,
    };
  });
}

/* ---------- Gmail ---------- */

export interface GmailFetched {
  messageId: string;
  threadId?: string;
  sender?: string;
  subject?: string;
  labelIds?: string[];
  messageTimestamp?: string;
  preview?: { body?: string; subject?: string };
  messageText?: string;
}

/** The messages of one `GMAIL_FETCH_EMAILS` call. */
export function gmailMessages(data: unknown): GmailFetched[] {
  const d = data as { messages?: GmailFetched[] };
  return (d.messages ?? []).filter((m) => m && typeof m.messageId === "string");
}

/** '"Priya Raman" <priya@x.com>' → "Priya Raman"; bare address → its local part, title-cased. */
export function senderName(from = ""): string {
  const quoted = from.match(/^\s*"?([^"<]+?)"?\s*</);
  if (quoted) return quoted[1].trim();
  const addr = from.match(/([^<>\s@]+)@[^<>\s]+/);
  if (addr) return addr[1].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return from.trim() || "Unknown";
}

const BULK_CATEGORIES = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS"];
const AUTOMATED_SENDER = /(no[-_.]?reply|do[-_.]?not[-_.]?reply|notifications?|mailer[-_]?daemon|postmaster|bounce|\[bot\])/i;

/**
 * Mail with no List-Unsubscribe header to go on (Composio's fast fetch has none): Gmail's bulk
 * categories and automated senders, unless Gmail itself marked the message important. A flag
 * only: the row still shows, background AI triage skips it.
 */
export function looksBulk(m: GmailFetched): boolean {
  const labels = m.labelIds ?? [];
  if (labels.includes("IMPORTANT") && !labels.includes("CATEGORY_PROMOTIONS")) return false;
  return labels.some((l) => BULK_CATEGORIES.includes(l)) || AUTOMATED_SENDER.test(m.sender ?? "");
}

/** Same words as the personal inbox's notes. */
export function mailNote(subject: string, labels: string[]): { note: string; urgency: Urgency } {
  const s = subject.toLowerCase();
  if (/\b(action required|please (verify|confirm|sign|review|approve|complete)|verify your|payment|overdue|past due|deadline|due)\b/.test(s)) return { note: "Action needed", urgency: 1 };
  if (/\b(invitation to|invites you|has invited you|you'?re invited)\b/.test(s)) return { note: "Invitation", urgency: 2 };
  if (labels.includes("IMPORTANT") && labels.includes("UNREAD")) return { note: "Important", urgency: 2 };
  return { note: labels.includes("UNREAD") ? "Unread" : "In your inbox", urgency: 3 };
}

/** A Gmail link that opens in the right account, by address; `/u/0` only when it's unknown. */
export function gmailUrl(id: string, account?: string): string {
  return `https://mail.google.com/mail/u/${account ? encodeURIComponent(account) : "0"}/#inbox/${id}`;
}

export function mailWaiting(fetched: GmailFetched[], channel: Exclude<Channel, "slack" | "personal">, account: string | undefined, now: Date): Message[] {
  // Everything in the inbox shows (2026-12-10); one row per conversation, its newest message.
  const seen = new Set<string>();
  return fetched
    .filter((m) => {
      const thread = m.threadId ?? m.messageId;
      if (seen.has(thread)) return false;
      seen.add(thread);
      return true;
    })
    .map((m) => {
      const subject = clip(decode(m.subject || m.preview?.subject || "(no subject)"), 140);
      const { urgency } = mailNote(subject, m.labelIds ?? []);
      const body = clip(decode(m.preview?.body || m.messageText || ""), 240);
      const when = m.messageTimestamp ? new Date(m.messageTimestamp) : now;
      return {
        key: `${channel}:${m.messageId}`,
        channel,
        sourceId: m.messageId,
        ...(m.threadId ? { threadId: m.threadId } : {}),
        from: senderName(m.sender),
        where: subject,
        text: body || subject,
        age: relativeAge(when, now),
        ...(Number.isFinite(when.getTime()) ? { at: when.getTime() } : {}),
        urgency,
        ...(looksBulk(m) ? { bulk: true } : {}),
        // Composio's fast fetch carries no headers, so labels and sender decide.
        group: classifyMessage({ from: m.sender }, m.labelIds ?? [], "gmail"),
        url: gmailUrl(m.messageId, account),
      };
    });
}

/* ---------- Clarify: to-do mail in another account ---------- */

/** The id of the label with this name (any case), from `GMAIL_LIST_LABELS`. */
export function findLabelId(data: unknown, name: string): string | null {
  const d = data as { labels?: { id?: unknown; name?: unknown }[] };
  const want = name.trim().toLowerCase();
  const hit = (d.labels ?? []).find((l) => typeof l?.name === "string" && l.name.trim().toLowerCase() === want && typeof l.id === "string");
  return hit ? (hit.id as string) : null;
}

/** Every label name in a `GMAIL_LIST_LABELS` answer. */
export function labelNames(data: unknown): string[] {
  const d = data as { labels?: { name?: unknown }[] } | null;
  return (d?.labels ?? []).flatMap((l) => (typeof l?.name === "string" ? [l.name] : []));
}

/** Gmail's search for a label by name: quoted, so spaces and @ survive. */
export const labelQuery = (name: string) => `label:"${name.replace(/"/g, "")}"`;

/**
 * Threads under an account's to-do label → Clarify items, one per conversation (its newest
 * message). The text is Gmail's preview only: the model sees no more than that from these inboxes.
 */
export function accountTodoItems(fetched: GmailFetched[], channel: "work" | "school", account: string | undefined, now: Date): ClarifyItem[] {
  const byThread = new Map<string, GmailFetched>();
  for (const m of fetched) {
    const key = m.threadId || m.messageId;
    const seen = byThread.get(key);
    if (!seen || Number(new Date(m.messageTimestamp ?? 0)) > Number(new Date(seen.messageTimestamp ?? 0))) byThread.set(key, m);
  }
  return [...byThread.entries()].map(([thread, m]) => {
    const when = m.messageTimestamp ? Date.parse(m.messageTimestamp) : NaN;
    return {
      kind: "email" as const,
      account: channel,
      id: thread,
      messageId: m.messageId,
      title: clip(decode(m.subject || m.preview?.subject || "(no subject)"), 140),
      detail: clip(stripInvisible(decode(m.preview?.body || m.messageText || "")), 1_500),
      from: senderName(m.sender),
      addedAt: Number.isFinite(when) ? when : now.getTime(),
      url: gmailUrl(thread, account),
    };
  });
}
