import assert from "node:assert/strict";
import test from "node:test";
import { readNutritionLabel } from "../lib/nutrition-label.ts";

const label = `Nutrition Facts
About 3 servings per container
Serving size 6 dumplings (170 g)
Amount per serving
Calories 250
Total Fat 7 g 9%
Saturated Fat 2g 10%
Sodium 740 mg 32%
Total Carbohydrate 29g 11%
Dietary Fiber 1g 4%
Protein 16g`;

test("a single-serving package label yields only the declared values", () => {
  assert.deepEqual(readNutritionLabel(label), {
    draft: {
      portion: "6 dumplings (170 g)",
      calories: 250,
      protein: 16,
      carbs: 29,
      fat: 7,
    },
    notices: [],
  });
});
test("other bases and unlabeled dual values cannot become a serving", () => {
  for (const heading of [
    "Per serving / per container",
    "Per 100 g",
    "Typical nutrition 100g",
    "Per: 100 ml",
    "Energy/100ml",
    "100 g  | 1 portion",
  ]) {
    const { draft, notices } = readNutritionLabel(
      label.replace("Amount per serving", heading),
    );
    assert.deepEqual(draft, { portion: "6 dumplings (170 g)" });
    assert.match(notices[0], /basis/);
  }
  const { draft } = readNutritionLabel(
    label
      .replace("Calories 250", "Calories 250 500")
      .replace("7 g 9%", "7 g 9% | 14g 18%"),
  );
  assert.equal(draft.calories, undefined);
  assert.equal(draft.fat, undefined);
});
test("reads zero, wrapped and decimal amounts but leaves missing and qualified values out", () => {
  const { draft } = readNutritionLabel(
    `Amount per serving\nServing size\n1 pot (100 g)\nEnergy 840 kJ / 200 kcal\nProtein 5,5 grams\nTotal Fat <1g\nSodium 120 mg\nTotal Carbohydrate\n0 g`,
  );
  assert.deepEqual(draft, {
    portion: "1 pot (100 g)",
    calories: 200,
    protein: 5.5,
    carbs: 0,
  });
  assert.equal(
    readNutritionLabel("Protein 7 g\nCalories 10").draft.protein,
    undefined,
  );
  assert.equal(
    readNutritionLabel("Per serving\nCalories 800 kJ").draft.calories,
    undefined,
  );
  assert.equal(
    readNutritionLabel("Per serving\nCalories from Fat 90").draft.calories,
    undefined,
  );
});
