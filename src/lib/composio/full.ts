/**
 * The whole message behind a work, school or Slack row, read through Composio when the row is
 * opened (`/api/messages/full`). Reads only, each through `runTool` and its allowlist. Answers
 * are kept small (Composio sends a `data_preview` for big ones, which `mcp.ts` treats as an
 * error), so a long conversation falls back to the one message, read as its headers plus a search
 * by Message-ID without the MIME payload. Held in RAM for two minutes so
 * opening a row again is instant; nothing is written to disk.
 */

import "server-only";
import { composioConversation, messageIdQuery, slackConversation, withHeaders, slackList, slackUserIds, type FullMessage, type SlackApiMessage } from "@/lib/full-message";
import { runTool } from "./client";
import { accountFor, slackSelfId } from "./data";
import { ComposioToolError } from "./mcp";

const TTL_MS = 2 * 60_000;
const NAMES_TTL_MS = 60 * 60_000;
/** Slack: the messages before this one in a DM or group DM, for context. */
const DM_CONTEXT = 6;
const THREAD_LIMIT = 30;
/** Name lookups per open; the rest stay "someone". */
const NAME_LOOKUPS = 8;

const cache = new Map<string, { at: number; value: FullMessage }>();
const names = new Map<string, { at: number; name: string }>();

async function cached(key: string, run: () => Promise<FullMessage>): Promise<FullMessage> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await run();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 100) cache.delete(cache.keys().next().value as string);
  return value;
}

const tooLarge = (err: unknown) => err instanceof ComposioToolError && /too large/.test(err.message);

export async function getComposioMail(channel: "work" | "school", messageId: string, threadId?: string): Promise<FullMessage> {
  const account = accountFor(channel);
  if (!account) throw new Error("Connect this channel in Composio first.");
  return cached(`${channel}:${messageId}:${threadId ?? ""}`, async () => {
    if (threadId) {
      try {
        return composioConversation(await runTool<unknown>("GMAIL_FETCH_MESSAGE_BY_THREAD_ID", account, { thread_id: threadId, user_id: "me" }), messageId);
      } catch (err) {
        // A long conversation is too big to send whole: the one message still is.
        if (!tooLarge(err)) throw err;
      }
    }
    // The one message. Its full MIME payload is too big for most HTML mail, so: its headers
    // (small), then a search by its Message-ID without the payload, which still carries the text.
    const meta = await runTool<unknown>("GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID", account, { message_id: messageId, format: "metadata", user_id: "me" });
    const query = messageIdQuery(meta);
    if (!query) throw new Error("This email can't be read here. Open it in Gmail.");
    const search = await runTool<unknown>("GMAIL_FETCH_EMAILS", account, { query, max_results: 2, verbose: true, include_payload: false, user_id: "me" }).catch(
      (err: unknown) => {
        throw tooLarge(err) ? new Error("This email is too long to show here. Open it in Gmail.") : err;
      },
    );
    const one = withHeaders(search, meta, messageId);
    if (!one) throw new Error("This email can't be read here. Open it in Gmail.");
    return { ...composioConversation(one, messageId), ...(threadId ? { more: 1 } : {}) };
  });
}

async function slackName(account: string, id: string): Promise<[string, string] | null> {
  const hit = names.get(id);
  if (hit && Date.now() - hit.at < NAMES_TTL_MS) return [id, hit.name];
  try {
    const d = await runTool<{ user?: { real_name?: string; name?: string; profile?: { real_name?: string; display_name?: string } } }>(
      "SLACK_RETRIEVE_DETAILED_USER_INFORMATION",
      account,
      { user: id },
    );
    const u = d.user;
    const name = u?.profile?.real_name || u?.real_name || u?.profile?.display_name || u?.name;
    if (!name) return null;
    names.set(id, { at: Date.now(), name });
    return [id, name];
  } catch {
    return null; // a name is nice to have; the message still shows
  }
}

export async function getSlackFull(channel: string, ts: string, threadTs?: string): Promise<FullMessage> {
  const account = accountFor("slack");
  if (!account) throw new Error("Connect Slack in Composio first.");
  return cached(`slack:${channel}:${ts}:${threadTs ?? ""}`, async () => {
    const thread = (root: string) =>
      runTool<unknown>("SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION", account, { channel, ts: root, limit: THREAD_LIMIT }).then(slackList);
    let list: SlackApiMessage[];
    let total: number | undefined;
    if (threadTs) {
      // A reply in a thread: the whole thread, root first.
      list = await thread(threadTs);
      total = (list.find((m) => m.ts === threadTs)?.reply_count ?? 0) + 1;
    } else {
      // The message and, in a DM, the few before it; channels only the message itself.
      const dm = channel.startsWith("D") || channel.startsWith("G");
      list = slackList(
        await runTool<unknown>("SLACK_FETCH_CONVERSATION_HISTORY", account, { channel, latest: ts, inclusive: true, limit: dm ? DM_CONTEXT + 1 : 1 }),
      );
      const self = list.find((m) => m.ts === ts);
      if (self?.reply_count) {
        const replies = await thread(ts);
        list = [...list.filter((m) => m.ts !== ts), ...replies];
        total = list.length - replies.length + self.reply_count + 1;
      }
    }
    const lookups = await Promise.all(slackUserIds(list).slice(0, NAME_LOOKUPS).map((id) => slackName(account, id)));
    return slackConversation(list, ts, Object.fromEntries(lookups.filter((x): x is [string, string] => x !== null)), slackSelfId(), total);
  });
}
