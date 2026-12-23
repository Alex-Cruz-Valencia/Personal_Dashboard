/**
 * The whole message behind a Messages row, opened in place: a Gmail conversation or a Slack
 * message with its thread. Pure: the loaders (`google/gmail.ts` `getMailThread`,
 * `composio/full.ts`) fetch, these functions shape and check, and the card renders plain text
 * only (no provider HTML ever reaches the page). Tested directly.
 *
 * `GET /api/messages/full?channel=&id=&thread=` is the one route; `parseFullRequest` checks it.
 */

import { decodeEntities, htmlToText } from "./google/mail-text";
import type { Channel } from "./messages";

export interface Attachment {
  name: string;
  type?: string;
  /** Bytes, when the source says. */
  size?: number;
  /** Slack only: the file's own page, which opens in Slack. */
  url?: string;
}

/** One message of the conversation, oldest first in `FullMessage.items`. */
export interface FullItem {
  id: string;
  from: string;
  /** Email only: the sender's address. */
  fromAddress?: string;
  /** Email only: the To and Cc headers, as written. */
  to?: string;
  cc?: string;
  /** ISO time, or "" when the source didn't say. */
  at: string;
  /** Plain text, already cleaned and capped. */
  body: string;
  /** Email only: the quoted earlier mail the sender's client appended, kept apart to fold away. */
  quoted?: string;
  attachments: Attachment[];
  /** The message the row is about; earlier ones are context. */
  focus?: boolean;
  /** Mine (Slack: my user id; email: the connected address). */
  mine?: boolean;
}

export interface FullMessage {
  kind: "mail" | "slack";
  /** Email: the subject. */
  subject?: string;
  items: FullItem[];
  /** More of the conversation exists than is shown (older mail, a long thread). */
  more?: number;
}

/* ---------- the request ---------- */

const GMAIL_ID = /^[0-9a-f]{8,32}$/i;
const SLACK_CHANNEL = /^[CDG][A-Z0-9]{6,20}$/;
const SLACK_TS = /^\d{9,11}\.\d{6}$/;
const CHANNELS: Channel[] = ["slack", "work", "school", "personal"];

export type FullRequest =
  | { channel: "slack"; slackChannel: string; ts: string; threadTs?: string }
  | { channel: Exclude<Channel, "slack">; messageId: string; threadId?: string };

/** The checked request, or null when any part is off. Ids never reach a URL unchecked. */
export function parseFullRequest(q: { channel?: string | null; id?: string | null; thread?: string | null }): FullRequest | null {
  const channel = q.channel as Channel;
  if (!CHANNELS.includes(channel) || typeof q.id !== "string") return null;
  const thread = q.thread || undefined;
  if (channel === "slack") {
    const [ch, ts, extra] = q.id.split(":");
    if (extra !== undefined || !SLACK_CHANNEL.test(ch ?? "") || !SLACK_TS.test(ts ?? "")) return null;
    if (thread !== undefined && !SLACK_TS.test(thread)) return null;
    return { channel, slackChannel: ch, ts, ...(thread && thread !== ts ? { threadTs: thread } : {}) };
  }
  if (!GMAIL_ID.test(q.id)) return null;
  if (thread !== undefined && !GMAIL_ID.test(thread)) return null;
  return { channel, messageId: q.id, ...(thread ? { threadId: thread } : {}) };
}

/* ---------- text ---------- */

/** Longest body kept per message; a newsletter can be far longer than anyone reads here. */
export const BODY_MAX = 20_000;
/** Most email messages shown from one conversation: the newest ones. */
export const MAIL_MAX = 8;

/** Normalized line breaks, no invisible characters, no runs of blank lines, capped. */
export function cleanBody(text: string, max = BODY_MAX): string {
  const t = text
    .replace(/\r\n?/g, "\n")
    .replace(/[​-‍͏﻿­]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}\n…` : t;
}

/**
 * Splits off what an email client quotes below a reply ("On Tue, Sam wrote:" and the `>` lines
 * after it, or Outlook's "From: … Sent: …" block), so the card shows the new words and folds
 * the rest, as Gmail does. Text with nothing quoted comes back whole.
 */
export function splitQuoted(body: string): { text: string; quoted?: string } {
  const lines = body.split("\n");
  let cut = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    const next = (lines[i + 1] ?? "").trim();
    // "On <date>, <name> wrote:" sometimes wraps onto a second line.
    if (/^On .{4,200}wrote:$/.test(l) || (/^On .{4,200}$/.test(l) && /wrote:$/.test(next) && !/^On /.test(next))) {
      cut = i;
      break;
    }
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(l)) {
      cut = i;
      break;
    }
    if (/^From:\s.+/.test(l) && lines.slice(i + 1, i + 5).some((x) => /^(Sent|Date):\s/.test(x.trim()))) {
      cut = i;
      break;
    }
    if (/^>/.test(l) && lines.slice(i).every((x) => !x.trim() || /^>/.test(x.trim()))) {
      cut = i;
      break;
    }
  }
  if (cut <= 0) return { text: body };
  const text = lines.slice(0, cut).join("\n").trim();
  const quoted = lines.slice(cut).join("\n").trim();
  return text ? { text, quoted } : { text: body };
}

export type Segment = { text: string } | { href: string; text: string };

/** Cuts a sign-off block: the "-- " delimiter, or a phone or app footer, when new words come before it. */
export function dropSignature(text: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l, i) => i > 0 && (/^--\s?$/.test(l) || /^(Sent from my |Sent from (Mail|Outlook) for |Get Outlook for )/i.test(l.trim())));
  return at > 0 ? lines.slice(0, at).join("\n").trimEnd() : text;
}

/**
 * An email as the AI should read it: the newest words only, with the quoted history and the
 * signature cut before any length cap, so a long thread doesn't spend the budget on old mail.
 */
export function newWords(body: string, max = BODY_MAX): string {
  return cleanBody(dropSignature(splitQuoted(cleanBody(body, Number.MAX_SAFE_INTEGER)).text), max);
}

/**
 * Text with its web addresses as links: only http(s), trailing punctuation left out. The card
 * renders segments as React text and `<a>`, so nothing in a message is ever read as markup.
 */
export function linkify(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /\bhttps?:\/\/[^\s<>"'()]+(?:\([^\s<>"'()]*\)[^\s<>"'()]*)*/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    let url = m[0];
    const trail = /[.,;:!?\]]+$/.exec(url)?.[0] ?? "";
    url = url.slice(0, url.length - trail.length);
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ href: url, text: url });
    last = at + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/* ---------- email ---------- */

/** '"Priya Raman" <priya@x.com>' → { name: "Priya Raman", address: "priya@x.com" }. */
export function splitAddress(from: string): { name: string; address?: string } {
  const address = /[^<>\s,"]+@[^<>\s,"]+/.exec(from)?.[0];
  const quoted = /^\s*"?([^"<]+?)"?\s*</.exec(from)?.[1]?.trim();
  if (quoted) return { name: quoted, address };
  if (address) return { name: address, address };
  return { name: from.trim() || "Unknown" };
}

/** Gmail API's message part, as `format=full` returns it. */
export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
}

export interface GmailApiMessage {
  id: string;
  threadId?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailPart;
}

const b64url = (data: string) => Buffer.from(data, "base64url").toString("utf8");
const headerOf = (p: GmailPart | undefined, name: string) =>
  p?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

/** The text of a message: its first text/plain part, else its HTML as text. */
export function partText(part: GmailPart | undefined): string {
  if (!part) return "";
  const find = (p: GmailPart, type: string): string | null => {
    if (p.mimeType === type && p.body?.data && !p.filename) return b64url(p.body.data);
    for (const c of p.parts ?? []) {
      const hit = find(c, type);
      if (hit) return hit;
    }
    return null;
  };
  const plain = find(part, "text/plain");
  if (plain && plain.trim()) return plain;
  const html = find(part, "text/html");
  return html ? htmlToText(html) : "";
}

/** Every named file in the message: attachments, and inline images that carry a name. */
export function partAttachments(part: GmailPart | undefined): Attachment[] {
  const out: Attachment[] = [];
  const walk = (p: GmailPart) => {
    if (p.filename) out.push({ name: p.filename, ...(p.mimeType ? { type: p.mimeType } : {}), ...(p.body?.size ? { size: p.body.size } : {}) });
    (p.parts ?? []).forEach(walk);
  };
  if (part) walk(part);
  return out;
}

const isoFromMs = (ms: string | number | undefined) => {
  const n = Number(ms);
  return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : "";
};

function mailItem(fields: { id: string; from: string; to: string; cc: string; at: string; text: string; attachments: Attachment[] }, me?: string): FullItem {
  const { name, address } = splitAddress(fields.from);
  const { text, quoted } = splitQuoted(cleanBody(fields.text));
  return {
    id: fields.id,
    from: decodeEntities(name),
    ...(address ? { fromAddress: address } : {}),
    ...(fields.to ? { to: fields.to } : {}),
    ...(fields.cc ? { cc: fields.cc } : {}),
    at: fields.at,
    body: text,
    ...(quoted ? { quoted } : {}),
    attachments: fields.attachments,
    ...(me && address && address.toLowerCase() === me.toLowerCase() ? { mine: true } : {}),
  };
}

/**
 * A conversation as cards, oldest first, without drafts; the row's own message is marked, and
 * only the newest `MAIL_MAX` are kept (the row's own always among them).
 */
function finishMail(items: (FullItem & { draft?: boolean })[], focusId: string, subject: string): FullMessage {
  const sorted = items.filter((i) => !i.draft).sort((a, b) => a.at.localeCompare(b.at));
  const focusAt = sorted.findIndex((i) => i.id === focusId);
  // Keep the newest few, but never drop the message the row is about.
  let kept = sorted.slice(-MAIL_MAX);
  if (focusAt >= 0 && !kept.some((i) => i.id === focusId)) kept = sorted.slice(focusAt, focusAt + MAIL_MAX);
  return {
    kind: "mail",
    subject: subject || "(no subject)",
    items: kept.map((k) => {
      const i: FullItem = { ...k };
      delete (i as { draft?: boolean }).draft;
      return i.id === focusId ? { ...i, focus: true } : i;
    }),
    ...(sorted.length > kept.length ? { more: sorted.length - kept.length } : {}),
  };
}

/** The personal inbox: Gmail API messages (a thread's, or the one) as a conversation. */
export function gmailConversation(messages: GmailApiMessage[], focusId: string, me?: string): FullMessage {
  const items = messages.map((m) => ({
    ...mailItem(
      {
        id: m.id,
        from: headerOf(m.payload, "From"),
        to: headerOf(m.payload, "To"),
        cc: headerOf(m.payload, "Cc"),
        at: isoFromMs(m.internalDate),
        text: partText(m.payload),
        attachments: partAttachments(m.payload),
      },
      me,
    ),
    draft: (m.labelIds ?? []).includes("DRAFT"),
  }));
  const focus = messages.find((m) => m.id === focusId) ?? messages[messages.length - 1];
  return finishMail(items, focusId, decodeEntities(headerOf(focus?.payload, "Subject")));
}

/** One message as Composio's Gmail tools return it (fetch by id, or each of a thread's). */
export interface ComposioMail {
  messageId?: string;
  threadId?: string;
  sender?: string;
  to?: string;
  subject?: string;
  labelIds?: string[];
  messageTimestamp?: string;
  messageText?: string;
  payload?: GmailPart;
  attachmentList?: { filename?: string; mimeType?: string; size?: number }[];
}

/**
 * The Gmail search that finds exactly one message by its Message-ID header (`rfc822msgid:`), from a
 * metadata answer's headers. Composio can't fetch one message's text without its whole MIME payload,
 * which is too big for most HTML mail; its list call can, so the message is found by search instead.
 * Null when the header is missing or holds anything a search term shouldn't.
 */
export function messageIdQuery(data: unknown): string | null {
  const d = data as ComposioMail;
  const raw = headerOf(d?.payload, "Message-ID").trim().replace(/^<|>$/g, "");
  return /^[^\s<>"'(){}]{3,250}@[^\s<>"'(){}]{1,250}$/.test(raw) ? `rfc822msgid:${raw}` : null;
}

/** The searched message (text, To, attachments) with the metadata answer's headers for Cc. */
export function withHeaders(search: unknown, meta: unknown, messageId: string): ComposioMail | null {
  const found = (search as { messages?: ComposioMail[] })?.messages?.find((m) => m?.messageId === messageId);
  if (!found) return null;
  const headers = (meta as ComposioMail)?.payload?.headers;
  return { ...found, ...(headers ? { payload: { headers } } : {}) };
}

/** Work and school mail: Composio's thread (or single message) answer as a conversation. */
export function composioConversation(data: unknown, focusId: string): FullMessage {
  const d = data as { messages?: ComposioMail[] } & ComposioMail;
  const list = (Array.isArray(d.messages) ? d.messages : [d]).filter((m) => m && typeof m.messageId === "string");
  const items = list.map((m) => {
    const cc = headerOf(m.payload, "Cc");
    const fromPayload = partText(m.payload);
    const files = m.attachmentList?.length
      ? m.attachmentList.filter((a) => a?.filename).map((a) => ({ name: String(a.filename), ...(a.mimeType ? { type: a.mimeType } : {}), ...(a.size ? { size: a.size } : {}) }))
      : partAttachments(m.payload);
    const at = m.messageTimestamp ? new Date(m.messageTimestamp) : null;
    return {
      ...mailItem({
        id: m.messageId as string,
        from: m.sender || headerOf(m.payload, "From"),
        to: m.to || headerOf(m.payload, "To"),
        cc,
        at: at && !Number.isNaN(at.getTime()) ? at.toISOString() : "",
        // Composio's own text is already plain; the parts are the fallback.
        text: m.messageText?.trim() ? m.messageText : fromPayload,
        attachments: files,
      }),
      draft: (m.labelIds ?? []).includes("DRAFT"),
    };
  });
  const focus = list.find((m) => m.messageId === focusId) ?? list[list.length - 1];
  return finishMail(items, focusId, decodeEntities(focus?.subject || headerOf(focus?.payload, "Subject")));
}

/* ---------- Slack ---------- */

export interface SlackApiMessage {
  ts: string;
  thread_ts?: string;
  reply_count?: number;
  text?: string;
  user?: string;
  username?: string;
  subtype?: string;
  bot_profile?: { name?: string };
  user_profile?: { real_name?: string; display_name?: string };
  files?: { name?: string; title?: string; mimetype?: string; size?: number; permalink?: string }[];
}

/** Slack's message list from history or replies. Slack reports some failures as `ok: false`. */
export function slackList(data: unknown): SlackApiMessage[] {
  const d = data as { ok?: boolean; error?: string; messages?: SlackApiMessage[] };
  if (d.ok === false) throw new Error(`Slack read failed: ${String(d.error ?? "unknown").slice(0, 60)}`);
  return (d.messages ?? []).filter((m) => m && typeof m.ts === "string");
}

/** User ids the card needs a name for: authors and `<@U…>` mentions without a name. */
export function slackUserIds(messages: SlackApiMessage[]): string[] {
  const ids = new Set<string>();
  for (const m of messages) {
    if (m.user && !m.user_profile?.real_name && !m.user_profile?.display_name) ids.add(m.user);
    for (const hit of (m.text ?? "").matchAll(/<@([A-Z0-9_]+)>/g)) ids.add(hit[1]);
  }
  return [...ids];
}

/** Slack markup as plain text, whole (the row's `slackText` clips it to a line). */
export function slackFullText(text: string, names: Record<string, string>, selfId?: string): string {
  const plain = text
    .replace(/<@([A-Z0-9_]+)(?:\|([^>]+))?>/g, (_, id: string, name?: string) => (id === selfId ? "@you" : `@${name ?? names[id] ?? "someone"}`))
    .replace(/<#[A-Z0-9_]+\|([^>]*)>/g, (_, name: string) => `#${name || "channel"}`)
    .replace(/<!(here|channel|everyone)[^>]*>/g, "@$1")
    .replace(/<!subteam\^[A-Z0-9]+\|([^>]+)>/g, "$1")
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, (_, url: string, label: string) => (label === url ? url : `${label} (${url})`))
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/<mailto:[^|>]+\|([^>]+)>/g, "$1");
  return cleanBody(decodeEntities(plain));
}

/** "aoun.ali" → "Aoun Ali", the same shape the row uses. */
const fromHandle = (h: string) => h.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Slack messages as cards, oldest first, the row's own marked. Join and leave notices are dropped. */
export function slackConversation(
  messages: SlackApiMessage[],
  focusTs: string,
  names: Record<string, string>,
  selfId?: string,
  total?: number,
): FullMessage {
  const seen = new Set<string>();
  const items = messages
    .filter((m) => !/^(channel|group)_(join|leave)$/.test(m.subtype ?? ""))
    .filter((m) => (seen.has(m.ts) ? false : (seen.add(m.ts), true)))
    .sort((a, b) => Number(a.ts) - Number(b.ts))
    .map((m): FullItem => {
      const name =
        (m.user && m.user === selfId ? "You" : undefined) ??
        m.user_profile?.real_name ??
        m.user_profile?.display_name ??
        (m.user ? names[m.user] : undefined) ??
        m.bot_profile?.name ??
        (m.username ? fromHandle(m.username) : "Someone");
      return {
        id: m.ts,
        from: name,
        at: isoFromMs(Number(m.ts) * 1000),
        body: slackFullText(m.text ?? "", names, selfId),
        attachments: (m.files ?? []).map((f) => ({
          name: f.title || f.name || "File",
          ...(f.mimetype ? { type: f.mimetype } : {}),
          ...(f.size ? { size: f.size } : {}),
          ...(f.permalink && /^https:\/\/[a-z0-9.-]+\.slack\.com\//i.test(f.permalink) ? { url: f.permalink } : {}),
        })),
        ...(m.ts === focusTs ? { focus: true } : {}),
        ...(selfId && m.user === selfId ? { mine: true } : {}),
      };
    });
  return { kind: "slack", items, ...(total && total > items.length ? { more: total - items.length } : {}) };
}

/** A Slack permalink's thread, when the message is a reply in one (`?thread_ts=…`). */
export function threadFromPermalink(url?: string): string | undefined {
  const ts = url ? /[?&]thread_ts=(\d{9,11}\.\d{6})/.exec(url)?.[1] : undefined;
  return ts && SLACK_TS.test(ts) ? ts : undefined;
}

/* ---------- display ---------- */

/** "12 KB", "1.4 MB". */
export function fileSize(bytes?: number): string {
  if (!bytes || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Sample conversations for `?comms=preview` rows, keyed by the row's source id. */
export function previewFull(channel: Channel, id: string, from: string, where: string, text: string): FullMessage {
  const at = new Date(Date.now() - 25 * 60_000).toISOString();
  if (channel === "slack") {
    return {
      kind: "slack",
      items: [
        { id: "p0", from: "You", at: new Date(Date.now() - 3 * 3600_000).toISOString(), body: "Pushed the new onboarding screens to the staging build.", attachments: [], mine: true },
        { id, from, at, body: `${text}\n\nI left a couple of comments on the second screen. (Sample message: nothing is connected.)`, attachments: [{ name: "onboarding-v3.fig", type: "application/octet-stream", size: 2_400_000 }], focus: true },
      ],
    };
  }
  return {
    kind: "mail",
    subject: where,
    items: [
      {
        id,
        from,
        fromAddress: `${from.split(/\s/)[0].toLowerCase()}@example.com`,
        to: "me@example.com",
        at,
        body: `Hi,\n\n${text}\n\nLet me know either way so I can confirm with everyone.\n\nThanks,\n${from.split(/\s/)[0]}`,
        quoted: "On Mon, someone wrote:\n> Sample earlier message (nothing is connected).",
        attachments: [{ name: "agenda.pdf", type: "application/pdf", size: 84_000 }],
        focus: true,
      },
    ],
  };
}
