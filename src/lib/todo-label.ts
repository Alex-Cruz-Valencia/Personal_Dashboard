/**
 * Clarify's to-do label, when an inbox doesn't have it. Gmail answers a search for a label
 * that doesn't exist with nothing, so without this a misnamed label looks like an empty inbox.
 */

/** Letters and digits only, any case: "@@TO-DO", "@ToDo" and "todo" all read "todo". */
const loose = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The label that's probably meant (same letters, different @, case or dashes), if there's one. */
export function similarLabel(names: readonly string[], wanted: string): string | null {
  const want = loose(wanted);
  if (!want) return null;
  return names.find((n) => n.trim().toLowerCase() !== wanted.trim().toLowerCase() && loose(n) === want) ?? null;
}

/** Thrown when an inbox has no label with the to-do label's name; `classifyError` explains it. */
export class MissingLabelError extends Error {
  override name = "MissingLabelError";
  constructor(
    /** The name looked for. */
    readonly label: string,
    /** Where, as it reads in a sentence: "work mail". */
    readonly where: string,
    /** The setting that names the label, e.g. COMPOSIO_WORK_TODO_LABEL. */
    readonly setting: string,
    /** A label that's probably the one meant. */
    readonly similar: string | null,
  ) {
    super(`No label named ${label} in ${where}`);
  }
}

/** The reason and fix shown in Clarify. */
export function missingLabelText(e: Pick<MissingLabelError, "label" | "where" | "setting" | "similar">): { reason: string; fix: string } {
  return {
    reason: `there's no label named "${e.label}" in ${e.where}`,
    fix: e.similar
      ? `It has "${e.similar}": set ${e.setting}=${e.similar} to use that one.`
      : `Create a label named "${e.label}" there, or set ${e.setting} to the label you use.`,
  };
}
