import type { TriageSuggestion } from "./types";

/**
 * Safer AI triage: the model may suggest clearing an email, but mail from a real person never gets
 * a one-click button for it. The suggestion still shows, as text, and the row's own Archive button
 * stays for a deliberate click. Lists, bulk mail and no-reply or notification senders keep their
 * one click. When unsure, a sender counts as a person (Buçinca et al. 2021, cognitive forcing).
 * Pure, so the reply queue and the tests share it.
 */

/** A sender's display name that says a machine sent it. Only clear signals; anything else is a person. */
const AUTOMATED = /(no[-_. ]?reply|do[-_. ]?not[-_. ]?reply|notifications?\b|notify\b|mailer[-_ ]?daemon|postmaster|bounces?\b|\[bot\]|\bbot\b|newsletter|digest\b|alerts?\b|automated)/i;

export interface Sender {
  /** The sender as the row shows it (a display name, or a name made from the address). */
  from: string;
  /** Gmail or Composio flagged it as bulk: a list, a promotion, automated mail. */
  bulk?: boolean;
}

/** A real person wrote it, as far as the dashboard can tell. Fails toward yes. */
export function fromRealPerson(s: Sender): boolean {
  if (s.bulk) return false;
  return !AUTOMATED.test(s.from);
}

/** Suggestions that take the email out of the inbox ("trash" in older answers maps to archive). */
const CLEARS = new Set<TriageSuggestion["action"]>(["archive"]);

/**
 * Whether the AI's suggestion may be applied with one click. Clearing a real person's email takes
 * the row's own button instead; everything else (reply, task, file, leave, and clearing bulk or
 * automated mail) keeps its one click.
 */
export function oneClickAllowed(s: Pick<TriageSuggestion, "action">, sender: Sender): boolean {
  return !(CLEARS.has(s.action) && fromRealPerson(sender));
}
