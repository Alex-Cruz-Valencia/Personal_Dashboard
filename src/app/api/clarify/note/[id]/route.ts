import { NextResponse } from "next/server";
import { sampleNoteBody } from "@/lib/clarify-sample";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { getNote, setNote, type NoteAction } from "@/lib/notion/data";
import { validNotionId } from "@/lib/notion/parse";
import { badId, rejectCrossSite } from "@/lib/request-guard";

/** A note's text, read from Notion when Clarify reaches it. */
export async function GET(_request: Request, ctx: RouteContext<"/api/clarify/note/[id]">) {
  const { id } = await ctx.params;
  if (forceMock || isDemoMode()) return NextResponse.json({ body: sampleNoteBody(id) });
  if (!features.notion) return NextResponse.json({ error: "Connect Notion first." }, { status: 400 });
  if (!validNotionId(id)) return badId();
  try {
    const { body } = await getNote(id);
    return NextResponse.json({ body });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}

/**
 * Take a note out of the in-tray, or put it back. Body:
 * { action: "sort", type?, projectId? } marks it Sorted, filed under that type and project;
 * { action: "restore", type?, projectIds? } puts it back in the in-tray as it was (undo);
 * { action: "trash" } and { action: "untrash" } move it to Notion's trash and back.
 * The type and project are checked against the in-tray's own; nothing else on the page changes.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/clarify/note/[id]">) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.notion) return NextResponse.json({ error: "Connect Notion first." }, { status: 400 });
  const { id } = await ctx.params;
  if (!validNotionId(id)) return badId();
  const change = parseNoteAction(await request.json().catch(() => ({})));
  if (!change) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  try {
    await setNote(id, change);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}

const shortText = (v: unknown) => (v === undefined || v === null ? null : typeof v === "string" && v.length > 0 && v.length <= 100 ? v : undefined);

function parseNoteAction(raw: unknown): NoteAction | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const type = shortText(r.type);
  if (type === undefined) return null;
  switch (r.action) {
    case "trash":
    case "untrash":
      return { action: r.action };
    case "sort": {
      const projectId = shortText(r.projectId);
      if (projectId === undefined || (projectId && !validNotionId(projectId))) return null;
      return { action: "sort", type, projectId };
    }
    case "restore": {
      const ids = r.projectIds === undefined ? [] : r.projectIds;
      if (!Array.isArray(ids) || ids.length > 10 || !ids.every((x) => typeof x === "string" && validNotionId(x))) return null;
      return { action: "restore", type, projectIds: ids as string[] };
    }
    default:
      return null;
  }
}
