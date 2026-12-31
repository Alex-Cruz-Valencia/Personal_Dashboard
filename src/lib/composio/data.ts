/**
 * Reads work and school channels through Composio: Slack, two Gmail inboxes and two calendars.
 * Each function throws on failure so `dashboard-data.ts` can record it with `soft()`; none of
 * them falls back quietly. Results are held in RAM briefly (messages 60s, calendars 5 min) so
 * the page's minute refresh doesn't re-run every search; nothing is written to disk.
 */

import "server-only";
import { config } from "@/lib/config";
import type { EventColor } from "@/lib/event-colors";
import type { GCalEvent } from "@/lib/google/calendar";
import type { Message } from "@/lib/messages";
import { dayBoundsUtc } from "@/lib/time";
import { runTool } from "./client";
import type { ClarifyItem } from "@/lib/types";
import { accountTodoItems, findLabelId, gmailMessages, labelNames, labelQuery, mailWaiting, slackMatches, slackWaiting } from "./parse";
import { MissingLabelError, similarLabel } from "@/lib/todo-label";

const MESSAGES_TTL_MS = 60_000;
/** Results per Slack search; much more and Composio sends only a preview. */
const SLACK_COUNT = 40;
const CALENDAR_TTL_MS = 5 * 60_000;
const PROFILE_TTL_MS = 60 * 60_000;

const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, ttl: number, run: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;
  const value = await run();
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** After a write (archive, mark read), so the next render reads the change. */
export function forgetMessages(): void {
  for (const k of [...cache.keys()]) if (k.startsWith("msgs:")) cache.delete(k);
}

/** After an event is changed here, so a work or school copy of it isn't read from before the change. */
export function forgetCalendars(): void {
  for (const k of [...cache.keys()]) if (k.startsWith("cal:")) cache.delete(k);
}

/** "2026-11-25": Slack's `after:` takes a whole day and is exclusive. */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/* ---------- Slack ---------- */

/** My Slack user id, learned from my own messages on the last read; marks "You" in a thread. */
let slackSelf: string | undefined;
export const slackSelfId = () => slackSelf;

function slackSearch(account: string, query: string) {
  return runTool<unknown>("SLACK_SEARCH_MESSAGES", account, { query, sort: "timestamp", sort_dir: "desc", count: SLACK_COUNT }).then(slackMatches);
}

export async function getSlackMessages(): Promise<Message[]> {
  const account = config.composio.slack;
  if (!account) return [];
  return cached("msgs:slack", MESSAGES_TTL_MS, async () => {
    const since = daysAgo(8);
    // My own recent messages: when I last spoke in each conversation, and my user id.
    const [incoming, outgoing] = await Promise.all([
      slackSearch(account, `to:me after:${since}`),
      slackSearch(account, `from:me after:${daysAgo(30)}`),
    ]);
    const selfId = outgoing.find((m) => m.user)?.user;
    if (selfId) slackSelf = selfId;
    const mentions = selfId ? await slackSearch(account, `<@${selfId}> after:${since}`) : [];
    return slackWaiting({ incoming, mentions, outgoing, selfId, now: new Date() });
  });
}

/* ---------- Gmail ---------- */

/** Everything in the inbox, newest first, as the personal inbox reads it (2026-12-10). */
const INBOX_QUERY = "in:inbox";
/** Newest messages per read. Kept modest: a large Composio answer comes back as a `data_preview`, which is an error. */
const INBOX_MAX = 50;

function profileEmail(account: string): Promise<string | undefined> {
  return cached(`profile:${account}`, PROFILE_TTL_MS, () =>
    runTool<{ emailAddress?: string; response_data?: { emailAddress?: string } }>("GMAIL_GET_PROFILE", account, {}).then(
      (d) => d.emailAddress ?? d.response_data?.emailAddress,
    ),
  );
}

async function mailbox(channel: "work" | "school", account: string | undefined): Promise<Message[]> {
  if (!account) return [];
  return cached(`msgs:${channel}`, MESSAGES_TTL_MS, async () => {
    const [data, email] = await Promise.all([
      runTool<unknown>("GMAIL_FETCH_EMAILS", account, { query: INBOX_QUERY, max_results: INBOX_MAX, verbose: false, include_payload: false }),
      // The address only makes links open in the right account; without it they use /u/0.
      profileEmail(account).catch(() => undefined),
    ]);
    return mailWaiting(gmailMessages(data), channel, email, new Date());
  });
}

export const getWorkMail = () => mailbox("work", config.composio.workMail);
export const getSchoolMail = () => mailbox("school", config.composio.schoolMail);

/** Which Composio account a channel's actions go through. */
export function accountFor(channel: "slack" | "work" | "school"): string | undefined {
  return channel === "slack" ? config.composio.slack : channel === "work" ? config.composio.workMail : config.composio.schoolMail;
}

/* ---------- Clarify: the to-do label in work and school mail ---------- */

const LABEL_TTL_MS = 60 * 60_000;

/** The to-do label's name in that inbox: its own setting, else the personal one's. */
export const todoLabelName = (channel: "work" | "school") =>
  (channel === "work" ? config.composio.workTodoLabel : config.composio.schoolTodoLabel) ?? config.google.todoLabel;

/** The inbox's labels as `GMAIL_LIST_LABELS` returns them, kept for an hour. */
const labelsOf = (account: string) => cached(`labels:${account}`, LABEL_TTL_MS, () => runTool<unknown>("GMAIL_LIST_LABELS", account, {}));

/**
 * Throws `MissingLabelError` when the inbox has no to-do label, since searching for one that
 * doesn't exist finds nothing and would pass for an empty inbox. The label list is read again
 * on the next try, so creating the label shows up at once.
 */
async function requireTodoLabel(channel: "work" | "school", account: string): Promise<string> {
  const data = await labelsOf(account);
  const name = todoLabelName(channel);
  const id = findLabelId(data, name);
  if (id) return id;
  cache.delete(`labels:${account}`);
  const setting = channel === "work" ? "COMPOSIO_WORK_TODO_LABEL" : "COMPOSIO_SCHOOL_TODO_LABEL";
  throw new MissingLabelError(name, `${channel} mail`, setting, similarLabel(labelNames(data), name));
}

/** Conversations under the to-do label in one Composio inbox; [] when that inbox isn't set up. */
export async function getAccountTodo(channel: "work" | "school"): Promise<ClarifyItem[]> {
  const account = accountFor(channel);
  if (!account) return [];
  await requireTodoLabel(channel, account);
  return cached(`msgs:todo:${channel}`, MESSAGES_TTL_MS, async () => {
    const [data, email] = await Promise.all([
      runTool<unknown>("GMAIL_FETCH_EMAILS", account, { query: labelQuery(todoLabelName(channel)), max_results: 20, verbose: false, include_payload: false }),
      profileEmail(account).catch(() => undefined),
    ]);
    return accountTodoItems(gmailMessages(data), channel, email, new Date());
  });
}

/**
 * Clarify's only writes to these inboxes: take a conversation off the to-do label (and, for
 * "archive", out of the inbox), or put it back for undo. Never trash, file, draft or send.
 */
export async function setAccountTodo(channel: "work" | "school", threadId: string, action: "clear" | "archive" | "restore", inbox = false): Promise<void> {
  const account = accountFor(channel);
  if (!account) throw new Error(`Composio ${channel} mail isn't set up`);
  const label = await requireTodoLabel(channel, account);
  const args =
    action === "restore"
      ? { thread_id: threadId, add_label_ids: inbox ? [label, "INBOX"] : [label] }
      : { thread_id: threadId, remove_label_ids: action === "archive" ? [label, "INBOX"] : [label] };
  await runTool("GMAIL_MODIFY_THREAD_LABELS", account, args, label);
  forgetMessages();
}

/* ---------- Calendars ---------- */

export interface ExtraCalendar {
  /** Same color as the channel in Messages, so a work meeting reads as work. */
  color: EventColor;
  events: GCalEvent[];
}

const EVENT_FIELDS =
  "items(id,iCalUID,sequence,originalStartTime,summary,location,hangoutLink,htmlLink,status,start,end,eventType,transparency,colorId," +
  "attendees(self,responseStatus),conferenceData(entryPoints(entryPointType,uri)))";

/** Every event of one calendar from the start of `fromIso` to the end of `toIso`. */
async function calendarEvents(account: string, fromIso: string, toIso: string, timezone: string): Promise<GCalEvent[]> {
  const { timeMin } = dayBoundsUtc(fromIso, timezone);
  const { timeMax } = dayBoundsUtc(toIso, timezone);
  return cached(`cal:${account}:${fromIso}:${toIso}:${timezone}`, CALENDAR_TTL_MS, async () => {
    const data = await runTool<{ items?: GCalEvent[]; response_data?: { items?: GCalEvent[] } }>("GOOGLECALENDAR_EVENTS_LIST", account, {
      calendarId: "primary",
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 250,
      timeZone: timezone,
      // Only what the agenda reads: a busy week's full events are too big for Composio to send.
      // Guests are left out; a read-only event shows its count, so just "self" and the answer.
      fields: EVENT_FIELDS,
    });
    const items = data.items ?? data.response_data?.items;
    if (!Array.isArray(items)) throw new Error("Composio GOOGLECALENDAR_EVENTS_LIST failed: no event list");
    return items;
  });
}

export async function getWorkCalendar(fromIso: string, toIso: string, timezone: string): Promise<ExtraCalendar | null> {
  const account = config.composio.workCalendar;
  return account ? { color: "sage", events: await calendarEvents(account, fromIso, toIso, timezone) } : null;
}

export async function getSchoolCalendar(fromIso: string, toIso: string, timezone: string): Promise<ExtraCalendar | null> {
  const account = config.composio.schoolCalendar;
  return account ? { color: "tangerine", events: await calendarEvents(account, fromIso, toIso, timezone) } : null;
}
