import type { NutritionGoals } from "./nutrition";

/**
 * Personal health preferences come from the deployment's environment, never the code, so a fresh
 * copy of the dashboard starts with no rest days and no nutrition goals. They aren't secrets, and
 * both the server and the browser need them, hence `NEXT_PUBLIC_`:
 *   NEXT_PUBLIC_HEALTH_REST_DAYS="wed,fri"
 *   NEXT_PUBLIC_NUTRITION_GOALS="calories=2400,protein=150"   (carbs= and fat= optional)
 */

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** "wed, Fri" → [3, 5]. Unknown names are ignored; empty or missing → no rest days. */
export function parseRestDays(raw: string | undefined): number[] {
  const out = new Set<number>();
  for (const part of (raw ?? "").split(",")) {
    const i = DAYS.indexOf(part.trim().slice(0, 3).toLowerCase());
    if (i >= 0) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

const LIMITS = { calories: 20000, protein: 1000, carbohydrate: 3000, fat: 1000 } as const;
const ALIASES: Record<string, keyof typeof LIMITS> = { calories: "calories", kcal: "calories", protein: "protein", carbs: "carbohydrate", carbohydrate: "carbohydrate", fat: "fat" };

/** "calories=2400,protein=150" → goals; null when nothing valid is set. */
export function parseNutritionGoals(raw: string | undefined): NutritionGoals | null {
  const goals: NutritionGoals = { protein: null, calories: null };
  let any = false;
  for (const part of (raw ?? "").split(",")) {
    const [k, v] = part.split("=").map((s) => s.trim().toLowerCase());
    const key = ALIASES[k ?? ""];
    const n = Number(v);
    if (!key || !v || !Number.isFinite(n) || n < 1 || n > LIMITS[key]) continue;
    goals[key] = Math.round(n);
    any = true;
  }
  return any ? goals : null;
}

export const OWNER_REST_WEEKDAYS: readonly number[] = parseRestDays(process.env.NEXT_PUBLIC_HEALTH_REST_DAYS);
export const OWNER_NUTRITION_GOALS: NutritionGoals | null = parseNutritionGoals(process.env.NEXT_PUBLIC_NUTRITION_GOALS);
