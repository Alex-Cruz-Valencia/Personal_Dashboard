/**
 * The only Composio tools the dashboard may run. Composio's key can do far more (send email,
 * post to Slack), so this list is the real guarantee: reads, marking a Slack conversation read,
 * and moving a Gmail message or conversation in or out of the inbox. Nothing that sends, posts, replies, drafts
 * or deletes. Pure, so it is tested directly; `client.ts` checks every call against it.
 */

export const READ_TOOLS = [
  "SLACK_SEARCH_MESSAGES",
  "GMAIL_FETCH_EMAILS",
  "GMAIL_GET_PROFILE",
  "GOOGLECALENDAR_EVENTS_LIST",
  /** Reading one message, or its conversation, in full when a row is opened. */
  "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID",
  "GMAIL_FETCH_MESSAGE_BY_THREAD_ID",
  /** A Slack message with what came just before it, its thread, and its people's names. */
  "SLACK_FETCH_CONVERSATION_HISTORY",
  "SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION",
  "SLACK_RETRIEVE_DETAILED_USER_INFORMATION",
] as const;

export const WRITE_TOOLS = [
  /** Moves the read cursor; Slack's "mark read". */
  "SLACK_SET_READ_CURSOR_IN_A_CONVERSATION",
  /** Limited below to INBOX and UNREAD: archive, unarchive (undo), mark read. */
  "GMAIL_ADD_LABEL_TO_EMAIL",
  /** The same, for a whole conversation: Archive clears the thread, as Gmail's own button does. */
  "GMAIL_MODIFY_THREAD_LABELS",
] as const;

export type ComposioTool = (typeof READ_TOOLS)[number] | (typeof WRITE_TOOLS)[number];

const ALLOWED = new Set<string>([...READ_TOOLS, ...WRITE_TOOLS]);

/** The only labels the dashboard moves: in or out of the inbox, read or unread. */
const LABELS = new Set(["INBOX", "UNREAD"]);

export class ToolNotAllowedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolNotAllowedError";
  }
}

const labelList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v == null ? [] : [String(v)]);

/** Throws unless this exact call is one the dashboard is allowed to make. */
export function assertAllowed(slug: string, args: Record<string, unknown>): asserts slug is ComposioTool {
  if (!ALLOWED.has(slug)) throw new ToolNotAllowedError(`Composio tool not allowed: ${slug}`);
  if (slug === "GMAIL_ADD_LABEL_TO_EMAIL" || slug === "GMAIL_MODIFY_THREAD_LABELS") {
    const labels = [...labelList(args.add_label_ids), ...labelList(args.remove_label_ids)];
    if (!labels.length || labels.some((l) => !LABELS.has(l))) {
      throw new ToolNotAllowedError("Only INBOX and UNREAD may change through Composio");
    }
  }
  // Gmail reads stay on the connected account; never another mailbox by address.
  if (slug.startsWith("GMAIL_") && args.user_id != null && args.user_id !== "me") {
    throw new ToolNotAllowedError("Gmail calls must use the connected account (user_id \"me\")");
  }
}
