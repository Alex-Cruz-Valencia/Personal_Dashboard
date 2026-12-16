/**
 * Video-call links and the calendar's Join button. Pure, so the server (reading Google's event)
 * and the client (deciding when Join shows) share one rule.
 *
 * Only https links on a known meeting host are ever used: a link pulled out of free text in an
 * invitation's location or description could point anywhere, and Join opens it in one keypress.
 */

/** Hosts (and their subdomains) that serve video calls. */
export const MEETING_HOSTS = [
  "meet.google.com",
  "zoom.us",
  "zoomgov.com",
  "teams.microsoft.com",
  "teams.live.com",
  "webex.com",
  "whereby.com",
  "chime.aws",
  "meet.jit.si",
  "bluejeans.com",
  "gotomeeting.com",
  "around.co",
] as const;

/** Join shows from this many minutes before a meeting starts until it ends. */
export const JOIN_LEAD_MINUTES = 10;

/** The URL itself when it's https on a known meeting host, else undefined. */
export function safeMeetingLink(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return undefined;
  const host = u.hostname.toLowerCase();
  return MEETING_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ? u.toString() : undefined;
}

const URL_RE = /https:\/\/[^\s<>"')\]]+/gi;

/** The first meeting link in a piece of free text (a location, a description). */
export function meetingLinkIn(text: string | undefined): string | undefined {
  for (const raw of text?.match(URL_RE) ?? []) {
    const link = safeMeetingLink(raw.replace(/[.,;:!?]+$/, ""));
    if (link) return link;
  }
  return undefined;
}

/** The parts of a Google Calendar event that can hold a call. */
export interface CallFields {
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  location?: string;
  description?: string;
}

/** The event's video call: Google's own Meet link, its conference entry, then the location and description. */
export function meetingLinkOf(event: CallFields): string | undefined {
  const video = event.conferenceData?.entryPoints?.filter((p) => p.entryPointType === "video").map((p) => p.uri) ?? [];
  for (const candidate of [event.hangoutLink, ...video]) {
    const link = safeMeetingLink(candidate);
    if (link) return link;
  }
  return meetingLinkIn(event.location) ?? meetingLinkIn(event.description);
}

/**
 * The link Join should open for the readout's event, or null: the event has a safe call link and
 * it's under way, or starts within `lead` minutes.
 */
export function joinLink(
  next: { mode: "now" | "next"; minutes: number; event: { meetingLink?: string } } | null,
  lead = JOIN_LEAD_MINUTES,
): string | null {
  if (!next) return null;
  const link = safeMeetingLink(next.event.meetingLink);
  if (!link) return null;
  return next.mode === "now" || next.minutes <= lead ? link : null;
}

/** What `joinTarget` needs of an event. */
export interface JoinableEvent {
  start: number;
  end: number;
  meetingLink?: string;
  allDay?: boolean;
  free?: boolean;
}

/**
 * The call Join opens right now: an event with a safe link that is under way or starts within
 * `lead` minutes. The readout's own event wins when it qualifies; otherwise the one starting last
 * (back to back, the meeting about to begin beats the one ending). Null when there's none.
 */
export function joinTarget<E extends JoinableEvent>(
  events: E[],
  nowHour: number,
  preferred?: E | null,
  lead = JOIN_LEAD_MINUTES,
): { link: string; event: E } | null {
  const ok = (e: E) =>
    !e.allDay && !e.free && e.end > nowHour && e.start - lead / 60 <= nowHour + 1e-9 && Boolean(safeMeetingLink(e.meetingLink));
  const pick = preferred && ok(preferred) ? preferred : events.filter(ok).sort((a, b) => b.start - a.start)[0];
  return pick ? { link: safeMeetingLink(pick.meetingLink) as string, event: pick } : null;
}

/** Keys typed into a field are the field's: "j" there is a letter, not Join. */
export function isTypingTarget(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
