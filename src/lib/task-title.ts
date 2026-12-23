/**
 * Task titles made from an email or a message. An email marked "to do" usually holds work ("send the
 * figures", "book the room"), so a task made from it is named for that work, never "Reply to Dana: …".
 * Pure, so Clarify, Messages and the reply queue share it and it's tested directly.
 */

const MAX = 140;

/** "Re: Fwd: Lab meeting" → "Lab meeting". */
export function cleanSubject(subject: string): string {
  return subject
    .replace(/^\s*((re|fwd?|fw|aw|sv|wg)\s*(\[\d+\])?\s*:\s*)+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX);
}

/**
 * A title that only says "answer this email": it starts with Re:/Fwd: or with reply, respond,
 * answer, write back or get back. "Email Dana the figures" and "Follow up with Sam about the room"
 * name real work, so they pass.
 */
export function isReplyShaped(title: string): boolean {
  return /^\s*((re|fwd?|fw)\s*:|(reply|respond|answer)\b|write back\b|get back to\b)/i.test(title);
}

/**
 * The starting title for a task made from an email: the AI's title when it names real work, else
 * the subject without Re:/Fwd:. The person can still edit it before saving.
 */
export function emailTaskTitle({ subject, aiTitle }: { subject: string; aiTitle?: string | null }): string {
  const ai = (aiTitle ?? "").replace(/\s+/g, " ").trim().slice(0, MAX);
  if (ai && !isReplyShaped(ai)) return ai;
  return cleanSubject(subject);
}

/**
 * The starting title for a task made from a Slack message: its first sentence, since a channel or
 * "DM" says nothing about the work.
 */
export function messageTaskTitle(text: string, fallback: string): string {
  const flat = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const first = flat.split(/(?<=[.!?])\s/)[0] ?? "";
  const title = (first.length > 100 ? `${first.slice(0, 99).trimEnd()}…` : first) || fallback;
  return title.slice(0, MAX);
}
