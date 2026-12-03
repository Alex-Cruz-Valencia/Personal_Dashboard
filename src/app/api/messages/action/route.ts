import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { accountFor, forgetMessages } from "@/lib/composio/data";
import { runTool } from "@/lib/composio/client";
import { features } from "@/lib/config";
import { archiveMessage, GMAIL_TAG } from "@/lib/google/gmail";
import { parseAction } from "@/lib/message-action";
import { rejectCrossSite } from "@/lib/request-guard";

/**
 * Archive (and its undo) or mark read, from the Messages card. Work, school and Slack go through
 * Composio, limited by `composio/allowlist.ts` to these label and read-cursor changes; the
 * personal inbox uses the dashboard's own Gmail connection. Nothing here sends or posts.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const req = parseAction(await request.json().catch(() => null));
  if (!req) return NextResponse.json({ error: "That action isn't available for this message." }, { status: 400 });

  try {
    if (req.channel === "personal") {
      if (!features.google) return NextResponse.json({ error: "Connect Google to archive mail from here." }, { status: 400 });
      await archiveMessage(req.messageId as string, req.action === "unarchive");
      revalidateTag(GMAIL_TAG, { expire: 0 });
      return NextResponse.json({ ok: true });
    }

    const account = features.composio ? accountFor(req.channel) : undefined;
    if (!account) return NextResponse.json({ error: "Connect this channel in Composio first." }, { status: 400 });

    if (req.action === "read" && req.slack) {
      await runTool("SLACK_SET_READ_CURSOR_IN_A_CONVERSATION", account, { channel: req.slack.channel, ts: req.slack.ts });
    } else {
      const label = req.action === "unarchive" ? { add_label_ids: ["INBOX"] } : { remove_label_ids: ["INBOX"] };
      await runTool("GMAIL_ADD_LABEL_TO_EMAIL", account, { message_id: req.messageId, ...label });
    }
    forgetMessages();
    return NextResponse.json({ ok: true });
  } catch (err) {
    // Tool name and status only (see client.ts); never the message.
    return NextResponse.json({ error: (err as Error).message.slice(0, 160) }, { status: 502 });
  }
}
