import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { getThreadsWith } from "@/lib/google/gmail";
import {
  gmailGuestQuery,
  gmailSearchUrl,
  matchPrepTasks,
  parsePrepRequest,
  prepGuests,
  prepTerms,
  todoistSearchQuery,
  type PrepResult,
} from "@/lib/meeting-prep";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { rejectCrossSite } from "@/lib/request-guard";
import { searchTaskNames } from "@/lib/tasks/todoist";

/**
 * Meeting prep for the event card, loaded when it opens: `POST { name, guests }` →
 * the last few threads with the guests (subject and date), open tasks that mention the event or a
 * guest, and the Gmail search for the rest. Reads only, no model call. POST rather than GET so
 * guests' addresses stay out of URLs and logs. Each part fails on its own: null, not empty.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  // Details on demand stay closed while privacy mode is on.
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const req = parsePrepRequest(body);
  if (!req) return NextResponse.json({ error: "Expected { name, guests }" }, { status: 400 });

  const { emails, names } = prepGuests(req.guests);
  const query = todoistSearchQuery(prepTerms(req.name, names));

  const [mail, tasks] = await Promise.all([
    features.google && emails.length
      ? getThreadsWith(emails).catch((err: Error) => {
          console.error(`[prep] Gmail: ${err.message.slice(0, 120)}`);
          return null;
        })
      : Promise.resolve(null),
    features.todoist && query
      ? searchTaskNames(query)
          .then((found) => matchPrepTasks(found, prepTerms(req.name, names)))
          .catch((err: Error) => {
            console.error(`[prep] Todoist: ${err.message.slice(0, 120)}`);
            return null;
          })
      : Promise.resolve(features.todoist ? [] : null),
  ]);

  const result: PrepResult = {
    searchUrl: mail?.searchUrl ?? gmailSearchUrl(gmailGuestQuery(emails)),
    threads: features.google && emails.length ? (mail?.threads ?? null) : [],
    tasks,
  };
  return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
}
