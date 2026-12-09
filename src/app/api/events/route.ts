import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { features } from "@/lib/config";
import { CALENDAR_TAG, createEvent, listWritableCalendars } from "@/lib/google/calendar";
import { resolveLocation } from "@/lib/location";
import { taskMarker } from "@/lib/plan";
import { rejectCrossSite } from "@/lib/request-guard";

interface PostBody {
  name?: string;
  /** "YYYY-MM-DD" */
  date?: string;
  /** "HH:MM", 24-hour */
  startTime?: string;
  endTime?: string;
  /** When blocking a Todoist task — tagged in the description so the Plan card skips it next time. */
  taskId?: string;
  /** Notes on the event, such as where it came from. */
  description?: string;
  /** One of the account's writable calendars; the main one when absent. */
  calendarId?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Create an event on the primary calendar, in the viewer's own timezone.
 * Body: { name, date, startTime, endTime, taskId?, description?, calendarId? }. A calendarId must be
 * one this account can write to, checked against Google's own list before it reaches a URL.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!features.google) {
    return NextResponse.json(
      { error: "Connect Google to add calendar events from here." },
      { status: 400 },
    );
  }

  let body: PostBody;
  try {
    body = (await request.json()) as PostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length > 1000) return NextResponse.json({ error: "name is too long" }, { status: 400 });
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  if (!body.date || !DATE.test(body.date) || !body.startTime || !TIME.test(body.startTime) || !body.endTime || !TIME.test(body.endTime)) {
    return NextResponse.json(
      { error: "date (YYYY-MM-DD), startTime and endTime (HH:MM) are required" },
      { status: 400 },
    );
  }
  if (body.endTime <= body.startTime) {
    return NextResponse.json({ error: "End time must be after start time" }, { status: 400 });
  }

  if (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 8000)) {
    return NextResponse.json({ error: "description is too long" }, { status: 400 });
  }

  let calendarId: string | undefined;
  if (body.calendarId !== undefined && body.calendarId !== "primary") {
    if (typeof body.calendarId !== "string" || body.calendarId.length > 300) return NextResponse.json({ error: "calendarId must be a calendar id" }, { status: 400 });
    try {
      const writable = await listWritableCalendars();
      if (!writable.some((c) => c.id === body.calendarId)) return NextResponse.json({ error: "That calendar can't be written to from here." }, { status: 400 });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 502 });
    }
    calendarId = body.calendarId;
  }

  const { timezone } = await resolveLocation();
  const description = body.taskId
    ? `Planned from the dashboard for a Todoist task. ${taskMarker(body.taskId)}`
    : body.description?.trim() || undefined;

  try {
    const id = await createEvent({
      summary: name,
      description,
      calendarId,
      start: { date: body.date, time: body.startTime, timeZone: timezone },
      end: { date: body.date, time: body.endTime, timeZone: timezone },
    });
    revalidateTag(CALENDAR_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
