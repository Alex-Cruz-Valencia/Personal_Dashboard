import { describe, expect, it } from "vitest";
import { parseNutritionGoals, parseRestDays } from "./owner-prefs";

describe("owner health preferences", () => {
  it("reads rest days by name, ignoring junk", () => {
    expect(parseRestDays("wed,Fri")).toEqual([3, 5]);
    expect(parseRestDays(" saturday , sunday, nope")).toEqual([0, 6]);
    expect(parseRestDays("")).toEqual([]);
    expect(parseRestDays(undefined)).toEqual([]);
  });
  it("reads nutrition goals and starts with none", () => {
    expect(parseNutritionGoals("calories=2400,protein=150")).toEqual({ calories: 2400, protein: 150 });
    expect(parseNutritionGoals("kcal=2000, carbs=250, fat=70")).toEqual({ calories: 2000, protein: null, carbohydrate: 250, fat: 70 });
    expect(parseNutritionGoals("protein=-5,calories=abc")).toBeNull();
    expect(parseNutritionGoals(undefined)).toBeNull();
  });
});
