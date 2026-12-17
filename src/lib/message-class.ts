/**
 * People or Updates: whether a message came from a person or from a list, a service or a bot.
 * Pure, so every reader (personal Gmail, Composio work/school Gmail, Slack) shares it and tests
 * hold it to fixtures. A grouping only, never a filter: both groups show every row (R39).
 *
 * Signals, strongest first:
 * - Slack: a bot (`bot_id`, `subtype: bot_message`, Slackbot, or a "[bot]" name).
 * - Mail: Gmail's own Updates, Forums, Promotions or Social category; an automated sender
 *   (no-reply, notifications, mailer-daemon, "[bot]"); a mailing-list header (RFC 2369
 *   `List-Unsubscribe`, or `Precedence: bulk|list`) unless Gmail marked the message Important.
 *
 * Anything else, or anything unclear, is People: a person's mail in Updates by mistake costs more
 * than a newsletter among people.
 */

export type MessageClass = "people" | "updates";
export type ClassSource = "gmail" | "slack";

/** Header (or Slack field) name → value; names match in any case. */
export type ClassHeaders = Record<string, string | undefined | null>;

const UPDATE_CATEGORIES = ["CATEGORY_UPDATES", "CATEGORY_FORUMS", "CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL"];
const AUTOMATED_SENDER =
  /(^|[<\s"'])(no[-_.]?reply|do[-_.]?not[-_.]?reply|notifications?|notify|mailer[-_]?daemon|postmaster|bounces?)([-_.+][^@\s]*)?@/i;
const BOT_NAME = /\[bot\]/i;
const LIST_PRECEDENCE = /\b(bulk|list|junk)\b/i;

function get(headers: ClassHeaders, name: string): string {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() === want && v) return String(v);
  return "";
}

export function classifyMessage(headers: ClassHeaders, labels: readonly string[], source: ClassSource): MessageClass {
  if (source === "slack") {
    const bot =
      Boolean(get(headers, "bot_id")) ||
      get(headers, "subtype") === "bot_message" ||
      get(headers, "user") === "USLACKBOT" ||
      BOT_NAME.test(get(headers, "username") || get(headers, "from"));
    return bot ? "updates" : "people";
  }

  const from = get(headers, "from");
  if (labels.some((l) => UPDATE_CATEGORIES.includes(l))) return "updates";
  if (BOT_NAME.test(from) || AUTOMATED_SENDER.test(from)) return "updates";
  const listHeader = Boolean(get(headers, "list-unsubscribe")) || LIST_PRECEDENCE.test(get(headers, "precedence"));
  // Calendar invites, shared-doc notices and some personal list mail carry a list header; Gmail's
  // Important mark is its own read that a person is behind it.
  if (listHeader && !labels.includes("IMPORTANT")) return "updates";
  return "people";
}

/** Rows split People first, then Updates, each keeping the order it came in. Every row stays. */
export function groupByClass<T extends { group?: MessageClass }>(rows: readonly T[]): { group: MessageClass; rows: T[] }[] {
  const people = rows.filter((r) => r.group !== "updates");
  const updates = rows.filter((r) => r.group === "updates");
  return [
    { group: "people" as const, rows: people },
    { group: "updates" as const, rows: updates },
  ].filter((g) => g.rows.length > 0);
}

export const CLASS_LABEL: Record<MessageClass, string> = { people: "People", updates: "Updates" };
