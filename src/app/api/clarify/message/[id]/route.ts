import { NextResponse } from "next/server";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { sampleBody } from "@/lib/clarify-sample";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { getMessageForDraft } from "@/lib/google/gmail";
import { accountBody } from "@/lib/clarify-inputs";
import { getAccountTodo } from "@/lib/composio/data";
import { validMessageId } from "@/lib/llm/guard";
import { badId } from "@/lib/request-guard";

const MAX_CHARS = 10_000;

/** The email's text, loaded when Clarify reaches it. */
export async function GET(request: Request, ctx: RouteContext<"/api/clarify/message/[id]">) {
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  if (forceMock || isDemoMode()) return NextResponse.json({ body: sampleBody((await ctx.params).id) });
  const { id } = await ctx.params;
  if (!validMessageId(id)) return badId();
  // Work or school mail: `?account=work&thread=<id>`, read through Composio, and only a conversation
  // still under that inbox's to-do label (`accountBody` checks the label list first).
  const url = new URL(request.url);
  const account = url.searchParams.get("account");
  if (account === "work" || account === "school") {
    const thread = url.searchParams.get("thread") ?? "";
    if (!validMessageId(thread)) return badId();
    if (!features.composio) return NextResponse.json({ error: "Connect Composio first." }, { status: 400 });
    try {
      const found = (await getAccountTodo(account)).find((t) => t.id === thread && t.messageId === id);
      if (!found) return NextResponse.json({ error: "That email is no longer labeled." }, { status: 404 });
      return NextResponse.json({ body: (await accountBody(account, id, thread)).slice(0, MAX_CHARS) });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 502 });
    }
  }
  if (!features.google) return NextResponse.json({ error: "Connect Google first." }, { status: 400 });
  try {
    const { body } = await getMessageForDraft(id);
    return NextResponse.json({ body: body.slice(0, MAX_CHARS) });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
