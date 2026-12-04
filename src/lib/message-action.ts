/**
 * The one write route for Messages, `POST /api/messages/action`: checks a request body before
 * anything reaches Slack or Gmail. Pure, tested directly.
 *
 * - archive / unarchive: email only (work, school, personal); unarchive is the undo. With a
 *   `threadId` the whole conversation moves, as Gmail's own Archive does; without, the one message.
 * - read: Slack only; moves the conversation's read cursor to that message.
 */

import type { Channel } from "./messages";

export type WriteAction = "archive" | "unarchive" | "read";

export interface ActionRequest {
  channel: Channel;
  action: WriteAction;
  /** Gmail: the message id. Slack: the channel id and message ts. */
  messageId?: string;
  /** Email: the conversation, when the row knows it. */
  threadId?: string;
  slack?: { channel: string; ts: string };
}

const GMAIL_ID = /^[0-9a-f]{8,32}$/i;
const SLACK_CHANNEL = /^[CDG][A-Z0-9]{6,20}$/;
const SLACK_TS = /^\d{9,11}\.\d{6}$/;
const MAIL: Channel[] = ["work", "school", "personal"];

/** The request, or null when anything about it is off. */
export function parseAction(body: unknown): ActionRequest | null {
  const b = body as { channel?: unknown; action?: unknown; sourceId?: unknown; threadId?: unknown } | null;
  if (!b || typeof b.sourceId !== "string") return null;
  const channel = b.channel as Channel;
  const action = b.action as WriteAction;

  if (action === "read") {
    if (channel !== "slack") return null;
    const [ch, ts, extra] = b.sourceId.split(":");
    if (extra !== undefined || !SLACK_CHANNEL.test(ch ?? "") || !SLACK_TS.test(ts ?? "")) return null;
    return { channel, action, slack: { channel: ch, ts } };
  }
  if (action === "archive" || action === "unarchive") {
    if (!MAIL.includes(channel) || !GMAIL_ID.test(b.sourceId)) return null;
    if (b.threadId === undefined || b.threadId === null) return { channel, action, messageId: b.sourceId };
    if (typeof b.threadId !== "string" || !GMAIL_ID.test(b.threadId)) return null;
    return { channel, action, messageId: b.sourceId, threadId: b.threadId };
  }
  return null;
}
