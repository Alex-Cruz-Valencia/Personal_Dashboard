import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { getComposioMail, getSlackFull } from "@/lib/composio/full";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { parseFullRequest, previewFull } from "@/lib/full-message";
import { getMailConversation } from "@/lib/google/gmail";
import { badId, rejectCrossSite } from "@/lib/request-guard";

/**
 * The whole message behind a Messages row, loaded when the row is opened:
 * `GET /api/messages/full?channel=work&id=<message id>&thread=<thread id>` (Slack: `id` is
 * `<channel id>:<ts>`, `thread` the thread's root ts). Reads only. The page's own origin only,
 * ids checked before they reach a URL, and errors name the source and status, never the mail.
 */
export async function GET(request: Request) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const q = new URL(request.url).searchParams;
  const req = parseFullRequest({ channel: q.get("channel"), id: q.get("id"), thread: q.get("thread") });
  if (!req) return badId();

  try {
    if (req.channel === "personal") {
      if (forceMock || isDemoMode()) {
        return NextResponse.json(previewFull("personal", req.messageId, "Sample sender", "Sample message", "This is sample mail: nothing is connected."));
      }
      if (!features.google) return NextResponse.json({ error: "Connect Google to read mail here." }, { status: 400 });
      return NextResponse.json(await getMailConversation(req.messageId, req.threadId), { headers: { "cache-control": "private, no-store" } });
    }
    if (!features.composio) return NextResponse.json({ error: "Connect this channel in Composio first." }, { status: 400 });
    const full =
      req.channel === "slack" ? await getSlackFull(req.slackChannel, req.ts, req.threadTs) : await getComposioMail(req.channel, req.messageId, req.threadId);
    return NextResponse.json(full, { headers: { "cache-control": "private, no-store" } });
  } catch (err) {
    // Tool name and status only (see composio/client.ts); never the message.
    return NextResponse.json({ error: (err as Error).message.slice(0, 160) }, { status: 502 });
  }
}
