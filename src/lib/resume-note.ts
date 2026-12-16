/**
 * The ready-to-resume note: one line saying where you left a task ("next: email Sam the draft").
 * It lives as the first line of the task's Todoist description, behind a marker, so it syncs to
 * every device and to Todoist itself, and it goes away with the task when the task is done.
 * Pure, so the description surgery is tested without a page.
 */

/** Starts the note's line in the description. Unusual enough that a person won't type it. */
export const RESUME_MARK = "↪ Next: ";

/** One line, short enough for a task row. */
export const MAX_RESUME_CHARS = 200;

/** One line of plain text: newlines folded to spaces, trimmed, capped. */
export function cleanResumeNote(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_RESUME_CHARS).trim();
}

/** The note in a description, or null when it has none. */
export function resumeNoteOf(description: string | undefined | null): string | null {
  if (!description) return null;
  const first = description.split("\n", 1)[0];
  if (!first.startsWith(RESUME_MARK)) return null;
  return first.slice(RESUME_MARK.length).trim() || null;
}

/** The description with its note line taken out, the rest untouched. */
export function withoutResumeNote(description: string | undefined | null): string {
  if (!description) return "";
  if (!description.startsWith(RESUME_MARK)) return description;
  const cut = description.indexOf("\n");
  return cut < 0 ? "" : description.slice(cut + 1);
}

/** The description with `note` as its first line (replacing any old note); an empty note removes it. */
export function withResumeNote(description: string | undefined | null, note: string): string {
  const rest = withoutResumeNote(description);
  const line = cleanResumeNote(note);
  if (!line) return rest;
  return rest ? `${RESUME_MARK}${line}\n${rest}` : `${RESUME_MARK}${line}`;
}
