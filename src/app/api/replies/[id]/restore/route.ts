import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { archiveMessage, GMAIL_TAG, unmoveMessage } from "@/lib/google/gmail";
import { validMessageId } from "@/lib/llm/guard";
import { badId, rejectCrossSite } from "@/lib/request-guard";

/** Back in the inbox: undo of an archive, or with { label } of a move to that label. */
export async function POST(request: Request, ctx: RouteContext<"/api/replies/[id]/restore">) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.google) return NextResponse.json({ error: "Connect Google first." }, { status: 400 });
  const { id } = await ctx.params;
  if (!validMessageId(id)) return badId();

  const { label } = (await request.json().catch(() => ({}))) as { label?: unknown };
  try {
    if (typeof label === "string" && label.trim()) await unmoveMessage(id, label.trim());
    else await archiveMessage(id, true);
    revalidateTag(GMAIL_TAG, { expire: 0 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
