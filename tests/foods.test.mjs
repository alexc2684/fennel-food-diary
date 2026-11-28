import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeProduct,
  scaleFood,
  searchFoods,
  searchLocalFoods,
} from "../lib/foods.ts";

const label = {
  code: "0016000275645",
  product_name: "Test cereal",
  brands: "Test brand",
  serving_size: "1 cup (38 g)",
  serving_quantity: "38",
  serving_quantity_unit: "g",
  nutriments: {
    "energy-kcal_100g": 400,
    proteins_100g: 10,
    carbohydrates_100g: 80,
    fat_100g: 4,
  },
};

test("finds manufacturer SKUs and scales the actual dumpling label", async () => {
  assert.equal(searchLocalFoods("Trader Joe's dumplings").length, 3);
  assert.equal(searchLocalFoods("TJs chicken dumplings").length, 1);
  const { items } = await searchFoods("054988");
  assert.equal(items[0].portion, "6 dumplings (170 g)");
  assert.deepEqual(scaleFood(items[0], 0.5), {
    calories: 125,
    protein: 8,
    carbs: 14.5,
    fat: 3.5,
  });
  assert.throws(() => scaleFood(items[0], NaN));
});

test("uses household portions for USDA foods", () => {
  assert.deepEqual(scaleFood(searchLocalFoods("eggs")[0], 2), {
    calories: 155,
    protein: 12.6,
    carbs: 1.1,
    fat: 10.6,
  });
});

test("converts per-100g nutrients to a labeled serving once", () => {
  const food = normalizeProduct(label);
  assert.equal(food.portion, "1 cup (38 g)");
  assert.equal(food.servingGrams, 38);
  assert.deepEqual(scaleFood(food, 2), {
    calories: 304,
    protein: 7.6,
    carbs: 60.8,
    fat: 3,
  });
});

test("does not invent a serving mass, energy, or missing macros", () => {
  const food = normalizeProduct({ ...label, serving_quantity: undefined });
  assert.equal(food.portion, "100 g");
  assert.equal(food.calories, 400);
  assert.equal(
    normalizeProduct({
      ...label,
      nutriments: { ...label.nutriments, fat_100g: null },
    }),
    undefined,
  );
  assert.equal(
    normalizeProduct({
      ...label,
      nutriments: { ...label.nutriments, "energy-kcal_100g": "" },
    }),
    undefined,
  );
  const beverage = normalizeProduct({
    ...label,
    serving_size: "250 mL",
    serving_quantity: 250,
    serving_quantity_unit: "ml",
  });
  assert.equal(beverage.servingGrams, undefined);
  assert.equal(beverage.portion, "250 mL");
});

test("prefers serving nutrients and converts kJ when needed", () => {
  const food = normalizeProduct({
    ...label,
    nutriments: {
      ...label.nutriments,
      energy_serving: 418.4,
      proteins_serving: 1,
      carbohydrates_serving: 2,
      fat_serving: 3,
    },
  });
  assert.deepEqual(scaleFood(food, 1), {
    calories: 100,
    protein: 1,
    carbs: 2,
    fat: 3,
  });
});

test("barcode reads are exact and keyword hits get their own labels", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path) => {
    const url = new URL(path);
    calls.push(url);
    if (url.hostname === "search.openfoodfacts.org")
      return Response.json({
        hits: [{ code: label.code }, { code: label.code }],
      });
    return Response.json({ product: label });
  });
  assert.equal(
    (await searchFoods("016000275645")).items[0].barcode,
    label.code,
  );
  assert.equal(calls.length, 1);
  assert.equal((await searchFoods("3017620422003")).items.length, 0);
  assert.equal(
    (await searchFoods("cheerios")).items[0].source,
    "Open Food Facts",
  );
  assert.equal(calls.length, 4);
});

test("keeps local matches and reports service failures", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 503 }),
  );
  const found = await searchFoods("TJ's dumplings");
  assert.equal(found.items.length, 3);
  assert.match(found.warning, /unavailable/);
});
