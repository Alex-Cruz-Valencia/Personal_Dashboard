import "server-only";
import { config } from "@/lib/config";
import type { Project } from "@/lib/types";
import { chat } from "./client";
import { readCorrectionsBlock } from "./ai-feedback-store";
import { readTaskStyle } from "./task-profile";
import { buildClarifyPrompt, clarifyEntries, parseClarify, type ClarifyChoices, type ClarifyInput, type ClarifySuggestion } from "./clarify-parse";

/**
 * Clarify: what a rough task or a to-do email really is, and the concrete next step. The model
 * only proposes; it fills in a form the person edits, and nothing is written until they click.
 * The prompt and the checks on the answer are pure, in `clarify-parse.ts`.
 */

export * from "./clarify-parse";

/** Suggestions, plus each accepted item's own entry so it can be kept (`clarifyEntries`). */
export async function clarifyItems(input: {
  items: ClarifyInput[];
  projects: Project[];
  labels: string[];
  todayIso: string;
  choices?: ClarifyChoices;
}): Promise<{ suggestions: ClarifySuggestion[]; entries: Map<string, Record<string, unknown>> }> {
  if (input.items.length === 0) return { suggestions: [], entries: new Map() };
  // How tasks are written here, then the latest corrections to Clarify suggestions.
  const style = (await Promise.all([readTaskStyle(), readCorrectionsBlock("clarify")])).filter(Boolean).join("\n\n");
  const { system, user } = buildClarifyPrompt({ ...input, me: config.userName ?? "me", style });
  // The token budget includes the model's hidden reasoning, so keep it roomy.
  const text = await chat({ system, user, maxTokens: 2500 });
  const suggestions = parseClarify(text, input.items, input.projects, input.labels, input.todayIso, input.choices);
  return { suggestions, entries: clarifyEntries(text, input.items, suggestions) };
}
