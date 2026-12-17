/**
 * One prompt slot above the calendar: of every banner that wants the morning's attention, one is
 * shown and the rest wait behind a quiet "n more". Pure, so the order is tested without a page
 * (`PromptSlot.tsx` asks each prompt whether it has something to say and renders the pick).
 *
 * The order (DESIGN_LOG → "One prompt slot"):
 *   1. source    — a read failed or Google's sign-in is about to end (`SourceNotice`). First, so a
 *                  broken source is never behind "n more".
 *   2. resume    — "Where did you leave it?" (`ResumePrompt`). Only ever asked right after the user's
 *                  own click (stopping Focus, or the task menu), so it answers that click.
 *   3. review    — the day review is due (`ReviewPrompt`).
 *   4. weekly    — the weekly review is due (`WeeklyPrompt`).
 *   5. highlight — no one thing picked today, so "Do next" suggests one (`DoNextPin`).
 *   6. since     — what changed since you last looked (`SinceLastLook`).
 */

import { buildTasks } from "./format";
import { splitOverdue } from "./overdue-group";
import { groupIssues, type SourceIssue } from "./source-issues";
import type { Density } from "./settings";
import type { Task } from "./types";

export type PromptKind = "source" | "resume" | "review" | "weekly" | "highlight" | "since";

export const PROMPT_ORDER: readonly PromptKind[] = ["source", "resume", "review", "weekly", "highlight", "since"];

/** Which prompts have something to say right now; a missing kind has nothing. */
export type PromptWants = Partial<Record<PromptKind, boolean>>;

export interface PromptPick {
  /** The one prompt shown, or null when none has anything to say. */
  winner: PromptKind | null;
  /** The others that want to show, in order, behind "n more". Never holds "source". */
  rest: PromptKind[];
}

/** The first wanting prompt in `PROMPT_ORDER` wins; the rest wait, in the same order. */
export function pickPrompt(wants: PromptWants): PromptPick {
  const wanting = PROMPT_ORDER.filter((k) => wants[k]);
  return { winner: wanting[0] ?? null, rest: wanting.slice(1) };
}

/** The quiet link beside the winner: "1 more", "3 more". */
export const moreLabel = (n: number): string => `${n} more`;

/** `SourceNotice` has a line to show: a failed Google sign-in, a failed read, or a sign-in about to end. */
export function sourceWants(issues: SourceIssue[], connectError: unknown, googleEnding: string | null | undefined): boolean {
  return Boolean(connectError) || groupIssues(issues).length > 0 || Boolean(googleEnding);
}

/**
 * The task card's Overdue group is on screen: some late task survives the card's density filter.
 * While it is, overdue is shown there and only there, so the header's overdue chip and the
 * morning review banner ("3 tasks are overdue") stand down.
 */
export function overdueInList(tasks: Task[], density: Density): boolean {
  return splitOverdue(buildTasks(tasks, density)).overdue.length > 0;
}

/** The day review banner has something to offer. */
export function reviewWants({
  count,
  mode,
  open,
  later,
  slot,
  closed,
  overdueShown,
}: {
  /** Tasks the review would go through (`reviewTasks`). */
  count: number;
  mode: "morning" | "night";
  /** The review is already open in the task card. */
  open: boolean;
  /** The `<date>:<mode>` slot put off with Later, if any. */
  later: string | null;
  slot: string;
  /** The night review closed the day. */
  closed: boolean;
  /** The Overdue group already shows the morning review's tasks. */
  overdueShown: boolean;
}): boolean {
  if (count === 0 || open || later === slot || closed) return false;
  return !(mode === "morning" && overdueShown);
}
