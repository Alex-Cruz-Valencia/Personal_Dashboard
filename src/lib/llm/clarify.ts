import "server-only";
import { config } from "@/lib/config";
import type { Project } from "@/lib/types";
import { chat } from "./client";
import { buildClarifyPrompt, parseClarify, type ClarifyChoices, type ClarifyInput, type ClarifySuggestion } from "./clarify-parse";

/**
 * Clarify: what a rough task or a to-do email really is, and the concrete next step. The model
 * only proposes; it fills in a form the person edits, and nothing is written until they click.
 * The prompt and the checks on the answer are pure, in `clarify-parse.ts`.
 */

export * from "./clarify-parse";

export async function clarifyItems(input: {
  items: ClarifyInput[];
  projects: Project[];
  labels: string[];
  todayIso: string;
  choices?: ClarifyChoices;
}): Promise<ClarifySuggestion[]> {
  if (input.items.length === 0) return [];
  const { system, user } = buildClarifyPrompt({ ...input, me: config.userName ?? "me" });
  // The token budget includes the model's hidden reasoning, so keep it roomy.
  return parseClarify(await chat({ system, user, maxTokens: 2500 }), input.items, input.projects, input.labels, input.todayIso, input.choices);
}
