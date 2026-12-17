/**
 * Phase 4 — the personal inbox via Gmail API v1.
 *
 * Every email in the inbox shows, promotional or not, newest first (2026-12-10; it used to be
 * curated to "needs a reply", which hid most of the inbox). Bulk mail is only flagged, so the
 * background AI triage can skip it.
 *
 * Also lets a message be cleared — trashed, or moved to a label ("folder") — so the inbox can
 * be worked from here instead of switching to Gmail.
 */

import "server-only";
import { config } from "@/lib/config";
import { gmailConversation, type FullMessage, type GmailApiMessage } from "@/lib/full-message";
import { relativeAge } from "@/lib/time";
import { classifyMessage } from "@/lib/message-class";
import type { ClarifyItem, Reply, Urgency, Waiting } from "@/lib/types";
import { pickWaiting, WAIT_MAX_DAYS, WAIT_MIN_DAYS, type ThreadLite } from "@/lib/waiting";
import { cleanSnippet, encodeAddresses, mimeHeader, newestPerThread, partsToText, replyRecipient } from "./mail-text";
import { googleFetch } from "./tokens";
import { MissingLabelError, similarLabel } from "@/lib/todo-label";
import { gmailGuestQuery, gmailSearchUrl, PREP_THREADS, type PrepThread } from "@/lib/meeting-prep";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

/** Cache tag on reply reads — mutations call `revalidateTag(GMAIL_TAG)`. */
export const GMAIL_TAG = "gmail";

interface GmailListResponse {
  messages?: { id: string; threadId: string }[];
}

interface GmailMessage {
  /** Gmail's preview of the text, HTML entities encoded. */
  snippet?: string;
  id: string;
  threadId?: string;
  internalDate: string;
  labelIds?: string[];
  payload?: { headers?: { name: string; value: string }[] };
}

function header(msg: GmailMessage, name: string): string {
  return (
    msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())
      ?.value ?? ""
  );
}

/** '"Priya Raman" <priya@x.com>' → "Priya Raman"; bare address → local part. */
function displayName(from: string): string {
  const quoted = from.match(/^\s*"?([^"<]+?)"?\s*</);
  if (quoted) return quoted[1].trim();
  const addr = from.match(/([^<>\s@]+)@[^<>\s]+/);
  if (addr) {
    return addr[1]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return from.trim() || "Unknown";
}

const MAILER_RE = /(mailer[-_]?daemon|postmaster|bounce[s]?|delivery[-_]?status)@/i;
const BOT_SENDER_RE = /\[bot\]/i;

/**
 * Bulk / automated mail a human isn't expected to act on. A flag only, never a filter: the row
 * still shows, the background AI triage just leaves it out.
 */
function looksLikeBulk(msg: GmailMessage): boolean {
  const labels = msg.labelIds ?? [];
  const important = labels.includes("IMPORTANT");

  // Automation accounts ("vercel[bot]", "dependabot[bot]" — GitHub's naming
  // for app/bot users) never need a reply, even when Gmail flags them
  // important, which it does for notifications on your own repos.
  if (BOT_SENDER_RE.test(header(msg, "From"))) return true;

  if (labels.includes("CATEGORY_PROMOTIONS")) return true;
  if (labels.includes("CATEGORY_SOCIAL")) return true;

  // A List-Unsubscribe header (or Precedence: bulk) means a mailing list —
  // drop it unless Gmail flagged it important (recruiter blasts, calendar
  // invites and shared-doc notices sometimes carry one).
  const bulkHeader =
    Boolean(header(msg, "List-Unsubscribe")) ||
    /\b(bulk|list|auto_reply)\b/i.test(header(msg, "Precedence"));
  if (bulkHeader && !important) return true;

  const addr = header(msg, "From").match(/[^<>\s]+@[^<>\s]+/)?.[0] ?? "";
  return MAILER_RE.test(addr);
}

/** Short chip + urgency, from the subject, unread state and importance. */
function classify(
  msg: GmailMessage,
  subject: string,
): { note: string; urgency: Urgency } {
  const s = subject.toLowerCase();
  const unread = msg.labelIds?.includes("UNREAD") ?? false;
  const important = msg.labelIds?.includes("IMPORTANT") ?? false;

  if (/\b(action required|please (verify|confirm|sign|review|approve|complete)|verify your|payment|overdue|past due|deadline)\b/.test(s)) {
    return { note: "Action needed", urgency: 1 };
  }
  if (/\b(shared (with you|a document)|via google (docs|drive|sheets)|added you)\b/.test(s)) {
    return { note: "Shared with you", urgency: 2 };
  }
  if (/\b(invitation to|invites you|has invited you|you'?re invited)\b/.test(s)) {
    return { note: "Invite", urgency: 2 };
  }
  if (s.includes("?") || /\b(can you|could you|are you able|let me know|thoughts\??|feedback)\b/.test(s)) {
    return { note: "Question", urgency: 2 };
  }
  if (/^re:/i.test(subject) || /\bre:/i.test(subject)) {
    return { note: "In a thread", urgency: unread ? 2 : 3 };
  }
  if (unread && important) return { note: "Flagged", urgency: 2 };
  if (unread) return { note: "Unread", urgency: 3 };
  return { note: "FYI", urgency: 3 };
}

/**
 * The newest inbox conversations shown. Everything in the inbox counts, but an inbox that's never
 * archived can hold thousands; past this many the rest is one click away in Gmail.
 */
export const MAX_REPLIES = 100;
/** Gmail answers 429 to too many requests in flight for one user, so metadata reads go in waves. */
const READ_PARALLEL = 10;

/** `fn` over `items`, at most `limit` at a time, results in the same order. */
async function inWaves<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function getReplies(): Promise<Reply[]> {
  const listUrl = new URL(`${BASE}/messages`);
  listUrl.searchParams.set("q", config.google.gmailQuery);
  // Messages, newest first; a conversation's newest message stands for it below. A long thread can
  // take several slots, so this reads past MAX_REPLIES to still fill it.
  listUrl.searchParams.set("maxResults", String(MAX_REPLIES * 2));

  const listRes = await googleFetch(listUrl, {
    next: { revalidate: 90, tags: [GMAIL_TAG] },
  });
  if (!listRes.ok) throw new Error(`Gmail list responded ${listRes.status}`);
  const list = (await listRes.json()) as GmailListResponse;
  const ids = newestPerThread(list.messages ?? []).slice(0, MAX_REPLIES);
  if (ids.length === 0) return [];

  const now = new Date();
  // One message that fails to load (deleted mid-request, a dropped connection)
  // drops out on its own instead of turning the whole list into sample mail.
  const settled = await inWaves(ids, READ_PARALLEL, async (id) => {
    const url = new URL(`${BASE}/messages/${id}`);
    url.searchParams.set("format", "metadata");
    for (const h of ["From", "Subject", "List-Unsubscribe", "Precedence"]) {
      url.searchParams.append("metadataHeaders", h);
    }
    const res = await googleFetch(url, {
      next: { revalidate: 90, tags: [GMAIL_TAG] },
    });
    if (!res.ok) throw new Error(`Gmail message ${id} responded ${res.status}`);
    return (await res.json()) as GmailMessage;
  });
  const messages = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (messages.length === 0) throw new Error("No Gmail message could be read");
  // Counts only, never content. A quiet shortfall here would just look like less mail.
  if (messages.length < ids.length) console.warn(`Gmail: read ${messages.length} of ${ids.length} messages`);

  return messages
    .map<Reply>((msg) => {
      const subject = header(msg, "Subject") || "(no subject)";
      const { note, urgency } = classify(msg, subject);
      const at = Number(msg.internalDate);
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: displayName(header(msg, "From")),
        subject,
        age: relativeAge(new Date(at), now),
        note,
        snippet: msg.snippet ? cleanSnippet(msg.snippet) : undefined,
        urgency,
        unread: msg.labelIds?.includes("UNREAD") ?? false,
        ...(Number.isFinite(at) ? { at } : {}),
        ...(looksLikeBulk(msg) ? { bulk: true } : {}),
        group: classifyMessage(
          { from: header(msg, "From"), "list-unsubscribe": header(msg, "List-Unsubscribe"), precedence: header(msg, "Precedence") },
          msg.labelIds ?? [],
          "gmail",
        ),
      };
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/* ---------- clearing a message from the card ---------- */

interface GmailLabelEntry {
  id: string;
  name: string;
  type?: string;
  color?: { textColor?: string; backgroundColor?: string };
}

export interface GmailLabelInfo {
  name: string;
  /** Gmail's own color for this label, when the user set one. */
  textColor?: string;
  backgroundColor?: string;
}

async function fetchAllLabels(): Promise<GmailLabelEntry[]> {
  const res = await googleFetch(`${BASE}/labels`);
  if (!res.ok) throw new Error(`Gmail labels responded ${res.status}`);
  const data = (await res.json()) as { labels?: GmailLabelEntry[] };
  return data.labels ?? [];
}

/**
 * User-created labels only — the "folders" a message can be moved to —
 * with Gmail's own color for each, when the user set one.
 */
export async function listGmailLabels(): Promise<GmailLabelInfo[]> {
  const labels = await fetchAllLabels();
  return labels
    .filter((l) => l.type === "user")
    .map((l) => ({
      name: l.name,
      textColor: l.color?.textColor,
      backgroundColor: l.color?.backgroundColor,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Gmail needs a label id, not its name, to modify a message. */
async function findOrCreateLabelId(name: string): Promise<string> {
  const existing = (await fetchAllLabels()).find(
    (l) => l.name.toLowerCase() === name.toLowerCase(),
  );
  if (existing) return existing.id;

  const res = await googleFetch(`${BASE}/labels`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name,
      labelListVisibility: "labelShow",
      messageListVisibility: "show",
    }),
  });
  if (!res.ok) throw new Error(`Gmail label create responded ${res.status}`);
  const created = (await res.json()) as { id: string };
  return created.id;
}

/** Archive: out of the inbox, nothing else changes. `undo` puts it back. */
export async function archiveMessage(id: string, undo = false): Promise<void> {
  const change = undo ? { addLabelIds: ["INBOX"] } : { removeLabelIds: ["INBOX"] };
  const res = await googleFetch(`${BASE}/messages/${id}/modify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
  if (!res.ok) throw new Error(`Gmail modify responded ${res.status}`);
}

/** Undo of `moveMessageToLabel`: back in the inbox, off the label. */
export async function unmoveMessage(id: string, labelName: string): Promise<void> {
  const labelId = await findOrCreateLabelId(labelName);
  const res = await googleFetch(`${BASE}/messages/${id}/modify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addLabelIds: ["INBOX"], removeLabelIds: [labelId] }),
  });
  if (!res.ok) throw new Error(`Gmail modify responded ${res.status}`);
}

/**
 * The "move to a folder" action: apply a label (creating it if it doesn't
 * exist yet) and pull the message out of the inbox. Read/unread state is
 * left alone — same as Gmail's own move-to-label behavior.
 */
export async function moveMessageToLabel(id: string, labelName: string): Promise<void> {
  const labelId = await findOrCreateLabelId(labelName);
  const res = await googleFetch(`${BASE}/messages/${id}/modify`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({ addLabelIds: [labelId], removeLabelIds: ["INBOX"] }),
  });
  if (!res.ok) throw new Error(`Gmail modify responded ${res.status}`);
}

/* ---------- reading one message and saving a reply draft ---------- */

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
  headers?: { name: string; value: string }[];
}

interface GmailFullMessage {
  id: string;
  threadId: string;
  payload?: GmailPart;
}

const b64urlDecode = (data: string) => Buffer.from(data, "base64url").toString("utf8");

/** First text/plain part, else the text/html part with tags stripped. */
function bodyText(part: GmailPart | undefined): string {
  if (!part) return "";
  const find = (p: GmailPart, type: string): string | null => {
    if (p.mimeType === type && p.body?.data) return b64urlDecode(p.body.data);
    for (const child of p.parts ?? []) {
      const hit = find(child, type);
      if (hit) return hit;
    }
    return null;
  };
  return partsToText(find(part, "text/plain"), find(part, "text/html"));
}

const headerOf = (part: GmailPart | undefined, name: string) =>
  part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

async function getFull(id: string): Promise<GmailFullMessage> {
  const res = await googleFetch(`${BASE}/messages/${id}?format=full`);
  if (!res.ok) throw new Error(`Gmail message responded ${res.status}`);
  return (await res.json()) as GmailFullMessage;
}

/** What the reply drafter needs: who it's from, the subject and the text. */
export async function getMessageForDraft(
  id: string,
): Promise<{ from: string; subject: string; body: string }> {
  const msg = await getFull(id);
  return {
    from: headerOf(msg.payload, "From"),
    subject: headerOf(msg.payload, "Subject"),
    body: bodyText(msg.payload),
  };
}

const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").trim();

/** The connected account's address. It can't change while the page runs, so it's cached. */
export async function getAccountEmail(): Promise<string> {
  const res = await googleFetch(`${BASE}/profile`, { next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`Gmail profile responded ${res.status}`);
  return ((await res.json()) as { emailAddress?: string }).emailAddress ?? "";
}

/**
 * The whole conversation behind a Messages row, for reading in place (`/api/messages/full`).
 * GETs only: the thread when the row knows it, else the one message.
 */
export async function getMailConversation(messageId: string, threadId?: string): Promise<FullMessage> {
  const url = threadId ? `${BASE}/threads/${threadId}?format=full` : `${BASE}/messages/${messageId}?format=full`;
  const [res, me] = await Promise.all([googleFetch(url, { cache: "no-store" }), getAccountEmail().catch(() => "")]);
  if (!res.ok) throw new Error(`Gmail ${threadId ? "thread" : "message"} responded ${res.status}`);
  const data = (await res.json()) as GmailApiMessage & { messages?: GmailApiMessage[] };
  return gmailConversation(threadId ? (data.messages ?? []) : [data], messageId, me);
}

/** A Gmail address in this account, not whichever account is signed in first in the browser. */
const mailUrl = (account: string, hash: string) => `https://mail.google.com/mail/u/${account || "0"}/#${hash}`;

/**
 * Save `text` as a threaded reply DRAFT to message `id`. Nothing is sent — the
 * draft sits in Gmail's Drafts until the user sends it. (`gmail.modify`
 * already covers creating drafts, so no new permission is needed.)
 */
export async function saveReplyDraft(id: string, text: string): Promise<{ url: string }> {
  const [msg, me] = await Promise.all([getFull(id), getAccountEmail().catch(() => "")]);
  const to = oneLine(
    replyRecipient(
      { from: headerOf(msg.payload, "From"), replyTo: headerOf(msg.payload, "Reply-To"), to: headerOf(msg.payload, "To") },
      me,
    ),
  );
  if (!to) throw new Error("The message has no sender to reply to.");
  const subjectRaw = oneLine(headerOf(msg.payload, "Subject"));
  const subject = /^re:/i.test(subjectRaw) ? subjectRaw : `Re: ${subjectRaw}`;
  const messageId = oneLine(headerOf(msg.payload, "Message-ID") || headerOf(msg.payload, "Message-Id"));
  const refs = oneLine(headerOf(msg.payload, "References"));

  const lines = [
    `To: ${encodeAddresses(to)}`,
    `Subject: ${mimeHeader(subject)}`,
    ...(messageId ? [`In-Reply-To: ${messageId}`, `References: ${[refs, messageId].filter(Boolean).join(" ")}`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    (Buffer.from(text, "utf8").toString("base64").match(/.{1,76}/g) ?? []).join("\r\n"),
  ];
  const raw = Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");

  const res = await googleFetch(`${BASE}/drafts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: { raw, threadId: msg.threadId } }),
  });
  if (!res.ok) throw new Error(`Gmail draft responded ${res.status}`);
  const created = (await res.json()) as { message?: { id?: string } };
  const draftMsg = created.message?.id;
  return { url: mailUrl(me, draftMsg ? `drafts?compose=${draftMsg}` : "drafts") };
}

/* ---------- the to-do label (Clarify mode) ---------- */

interface GmailThread {
  id: string;
  messages?: (GmailMessage & { snippet?: string })[];
}

/** The to-do label's id, or null when the account has no such label. */
async function todoLabelId(): Promise<string | null> {
  const wanted = config.google.todoLabel.toLowerCase();
  return (await fetchAllLabels()).find((l) => l.name.toLowerCase() === wanted)?.id ?? null;
}

/**
 * Threads under the to-do label. Threads, not messages: a label on two messages of one
 * conversation is one thing to clarify, and clearing it has to clear both.
 */
export async function getTodoThreads(): Promise<ClarifyItem[]> {
  const label = await todoLabelId();
  if (!label) {
    // Not an empty list: a misnamed label would pass for "nothing waiting".
    const names = (await fetchAllLabels()).map((l) => l.name);
    throw new MissingLabelError(config.google.todoLabel, "your Gmail", "GMAIL_TODO_LABEL", similarLabel(names, config.google.todoLabel));
  }
  const listUrl = new URL(`${BASE}/threads`);
  listUrl.searchParams.set("labelIds", label);
  listUrl.searchParams.set("maxResults", "50");
  const listRes = await googleFetch(listUrl, { cache: "no-store" });
  if (!listRes.ok) throw new Error(`Gmail threads responded ${listRes.status}`);
  const ids = (((await listRes.json()) as { threads?: { id: string }[] }).threads ?? []).map((t) => t.id);

  const settled = await Promise.allSettled(
    ids.map(async (id) => {
      const url = new URL(`${BASE}/threads/${id}`);
      url.searchParams.set("format", "metadata");
      for (const h of ["From", "Subject"]) url.searchParams.append("metadataHeaders", h);
      const res = await googleFetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`Gmail thread ${id} responded ${res.status}`);
      return (await res.json()) as GmailThread;
    }),
  );
  return settled.flatMap<ClarifyItem>((r) => {
    if (r.status !== "fulfilled") return [];
    const msg = r.value.messages?.filter((m) => m.labelIds?.includes(label)).at(-1);
    if (!msg) return [];
    return [
      {
        kind: "email",
        id: r.value.id,
        messageId: msg.id,
        title: header(msg, "Subject") || "(no subject)",
        from: displayName(header(msg, "From")),
        detail: msg.snippet ? cleanSnippet(msg.snippet) : undefined,
        addedAt: Number(msg.internalDate),
      },
    ];
  });
}

/** How many threads wait under the to-do label; the page shows this on every render, so it's cached. */
export async function getTodoCount(): Promise<number> {
  const label = await todoLabelId();
  if (!label) return 0;
  const res = await googleFetch(`${BASE}/labels/${label}`, { next: { revalidate: 90, tags: [GMAIL_TAG] } });
  if (!res.ok) throw new Error(`Gmail label responded ${res.status}`);
  return ((await res.json()) as { threadsTotal?: number }).threadsTotal ?? 0;
}

async function modifyThread(id: string, change: { addLabelIds?: string[]; removeLabelIds?: string[] }): Promise<void> {
  const res = await googleFetch(`${BASE}/threads/${id}/modify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
  if (!res.ok) throw new Error(`Gmail modify responded ${res.status}`);
}

/**
 * Archive the whole conversation, like Gmail's own button: every message in it leaves the inbox,
 * so the thread doesn't linger there through an earlier message. `undo` puts the thread back.
 * A later reply still arrives in the inbox and brings the conversation back.
 */
export async function archiveThread(id: string, undo = false): Promise<void> {
  await modifyThread(id, undo ? { addLabelIds: ["INBOX"] } : { removeLabelIds: ["INBOX"] });
}

/** Clarified: the thread leaves the to-do label. Everything else about it stays as it was. */
export async function clearTodoLabel(id: string): Promise<void> {
  const label = await todoLabelId();
  if (label) await modifyThread(id, { removeLabelIds: [label] });
}

/**
 * Filed: under `labelName` (created if new), out of the to-do label and out of the inbox.
 * Resolves to whether it was in the inbox, so an undo puts it back only if it was.
 */
export async function fileTodoThread(id: string, labelName: string): Promise<boolean> {
  const [target, todo] = await Promise.all([findOrCreateLabelId(labelName), todoLabelId()]);
  const before = await googleFetch(`${BASE}/threads/${id}?format=minimal`);
  if (!before.ok) throw new Error(`Gmail thread responded ${before.status}`);
  const { messages = [] } = (await before.json()) as { messages?: { labelIds?: string[] }[] };
  const wasInbox = messages.some((m) => m.labelIds?.includes("INBOX"));
  await modifyThread(id, { addLabelIds: [target], removeLabelIds: [...(todo ? [todo] : []), "INBOX"] });
  return wasInbox;
}

/** Undo of clearing or filing: back on the to-do label, and off `labelName` if it was filed. */
export async function restoreTodoThread(id: string, labelName?: string, inbox = false): Promise<void> {
  const [todo, target] = await Promise.all([todoLabelId(), labelName ? findOrCreateLabelId(labelName) : null]);
  await modifyThread(id, {
    addLabelIds: [...(todo ? [todo] : []), ...(inbox ? ["INBOX"] : [])],
    removeLabelIds: target ? [target] : [],
  });
}

/**
 * Let go of a to-do email: off the to-do label and out of the inbox, kept in All Mail. Email is
 * never trashed here (`no-send.ts`). Resolves to whether it was in the inbox, for the undo.
 */
export async function archiveTodoThread(id: string): Promise<boolean> {
  const todo = await todoLabelId();
  const before = await googleFetch(`${BASE}/threads/${id}?format=minimal`);
  if (!before.ok) throw new Error(`Gmail thread responded ${before.status}`);
  const { messages = [] } = (await before.json()) as { messages?: { labelIds?: string[] }[] };
  const wasInbox = messages.some((m) => m.labelIds?.includes("INBOX"));
  await modifyThread(id, { removeLabelIds: [...(todo ? [todo] : []), "INBOX"] });
  return wasInbox;
}

/**
 * Sent threads still waiting on an answer. Reads only: a thread list from Sent, then each thread's
 * headers and snippets. `pickWaiting` decides which count.
 */
export async function getWaiting(): Promise<Waiting[]> {
  const listUrl = new URL(`${BASE}/threads`);
  listUrl.searchParams.set("q", `in:sent -in:chats newer_than:${WAIT_MAX_DAYS + 1}d older_than:${WAIT_MIN_DAYS}d`);
  listUrl.searchParams.set("maxResults", "30");
  const opts = { next: { revalidate: 300, tags: [GMAIL_TAG] } };
  const [listRes, me] = await Promise.all([googleFetch(listUrl, opts), getAccountEmail()]);
  if (!listRes.ok) throw new Error(`Gmail sent threads responded ${listRes.status}`);
  const ids = (((await listRes.json()) as { threads?: { id: string }[] }).threads ?? []).map((t) => t.id);

  const settled = await Promise.allSettled(
    ids.map(async (id) => {
      const url = new URL(`${BASE}/threads/${id}`);
      url.searchParams.set("format", "metadata");
      for (const h of ["From", "To", "Subject"]) url.searchParams.append("metadataHeaders", h);
      const res = await googleFetch(url, opts);
      if (!res.ok) throw new Error(`Gmail thread ${id} responded ${res.status}`);
      return (await res.json()) as GmailThread;
    }),
  );
  const threads = settled.flatMap<ThreadLite>((r) =>
    r.status === "fulfilled"
      ? [
          {
            id: r.value.id,
            messages: (r.value.messages ?? []).map((m) => ({
              id: m.id,
              from: header(m, "From"),
              to: header(m, "To"),
              subject: header(m, "Subject"),
              snippet: m.snippet ?? "",
              at: Number(m.internalDate),
              draft: m.labelIds?.includes("DRAFT") ?? false,
            })),
          },
        ]
      : [],
  );
  return pickWaiting(threads, me, Date.now()).map((w) => ({ ...w, url: mailUrl(me, `all/${w.id}`) }));
}

/**
 * Meeting prep: the newest few threads with any of these addresses, subject and date only, plus
 * the Gmail search that finds all of them. Reads only (a thread list, then each thread's headers).
 */
export async function getThreadsWith(emails: string[]): Promise<{ threads: PrepThread[]; searchUrl: string }> {
  const query = gmailGuestQuery(emails);
  const me = await getAccountEmail().catch(() => "");
  const searchUrl = gmailSearchUrl(query, me || undefined);
  if (!emails.length) return { threads: [], searchUrl };
  const listUrl = new URL(`${BASE}/threads`);
  listUrl.searchParams.set("q", query);
  listUrl.searchParams.set("maxResults", String(PREP_THREADS));
  const opts = { next: { revalidate: 300, tags: [GMAIL_TAG] } };
  const listRes = await googleFetch(listUrl, opts);
  if (!listRes.ok) throw new Error(`Gmail search responded ${listRes.status}`);
  const ids = (((await listRes.json()) as { threads?: { id: string }[] }).threads ?? []).map((t) => t.id).slice(0, PREP_THREADS);
  const settled = await Promise.allSettled(
    ids.map(async (id) => {
      const url = new URL(`${BASE}/threads/${id}`);
      url.searchParams.set("format", "metadata");
      url.searchParams.append("metadataHeaders", "Subject");
      const res = await googleFetch(url, opts);
      if (!res.ok) throw new Error(`Gmail thread responded ${res.status}`);
      return (await res.json()) as GmailThread;
    }),
  );
  const threads = settled.flatMap<PrepThread>((r) => {
    if (r.status !== "fulfilled") return [];
    const msgs = r.value.messages ?? [];
    if (!msgs.length) return [];
    return [
      {
        id: r.value.id,
        subject: oneLine(header(msgs[0], "Subject")) || "(no subject)",
        at: Math.max(...msgs.map((m) => Number(m.internalDate) || 0)),
        url: mailUrl(me, `all/${r.value.id}`),
      },
    ];
  });
  return { threads, searchUrl };
}
