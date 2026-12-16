/**
 * Which events take up the day. Pure, shared by conflicts, tight turnarounds, free gaps and booked
 * hours, so they all agree.
 *
 * An event marked "free" in Google is drawn but holds no time. Neither does an invitation you
 * haven't answered yet: you may not go, so it shouldn't raise a conflict against a meeting you
 * did accept, or eat the free time around it. Maybe ("tentative") still counts as busy.
 */

import type { AgendaEvent, RsvpStatus } from "./types";

/** An invitation still waiting for your answer. */
export const unanswered = (e: Pick<AgendaEvent, "response">): boolean => e.response === "needsAction";

/** Booked time: neither marked free nor an unanswered invitation. */
export const takesTime = (e: Pick<AgendaEvent, "free" | "response">): boolean => !e.free && !unanswered(e);

const ANSWERS: readonly RsvpStatus[] = ["accepted", "declined", "tentative", "needsAction"];

/**
 * Your own answer from Google's guest list, when you're on it. Undefined for your own events
 * (no guest list, or one Google left you off), so they stay ordinary booked time.
 */
export function selfResponse(attendees: { self?: boolean; responseStatus?: string }[] | undefined): RsvpStatus | undefined {
  const me = attendees?.find((a) => a.self);
  return me && ANSWERS.includes(me.responseStatus as RsvpStatus) ? (me.responseStatus as RsvpStatus) : undefined;
}

/** The undo toast after answering an invitation here. */
export function rsvpToast(status: RsvpStatus): string {
  if (status === "accepted") return "Answered yes";
  if (status === "declined") return "Answered no";
  if (status === "tentative") return "Answered maybe";
  return "Answer cleared";
}
