import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
const { estimateDescription } = await tsImport(
  "../lib/food-description.ts",
  import.meta.url,
);

test("understands a mixed spoken meal including fractions and natural counts", async () => {
  const result = await estimateDescription(
    "For breakfast, I had two eggs and half an avocado.",
    [],
  );
  assert.deepEqual(
    result.items.map((item) => [item.food.name, item.servings]),
    [
      ["Hard-boiled egg", 2],
      ["Avocado", 0.5],
    ],
  );
  assert.deepEqual(result.unmatched, []);
});

test("converts counted dumplings and gram or ounce portions into label servings", async () => {
  const dumplings = await estimateDescription(
    "three Trader Joe’s chicken soup dumplings",
    [],
  );
  assert.equal(dumplings.items[0].servings, 0.5);
  const rice = await estimateDescription("150 g cooked rice", []);
  assert.equal(rice.items[0].servings, 150 / 158);
  const protein = await estimateDescription("4oz roasted chicken breast", []);
  assert.equal(protein.items[0].servings, (4 * 28.349523125) / 86);
});

test("does not silently exclude unknown foods or select an ambiguous product", async () => {
  const { items, unmatched } = await estimateDescription(
    "a banana, my mystery smoothie and Trader Joe’s dumplings",
    [],
  );
  assert.equal(items.length, 1);
  assert.equal(unmatched.length, 2);
  assert.match(unmatched[0], /mystery smoothie/);
  assert.match(unmatched[1], /pork.*vegetable/);
  assert.equal(
    (await estimateDescription("one cup of boiled eggs", [])).items.length,
    0,
  );
});

test("repeats the latest personal dish and preserves prior serving multiplicity", async () => {
  const earlier = {
    id: "first",
    name: "My oat bowl",
    date: "2026-11-20",
    meal: "Breakfast",
    portion: "1 bowl (240 g)",
    servings: 1,
    calories: 220,
    protein_g: 9,
    carbs_g: 30,
    fat_g: 7,
    source: "Manual",
    source_url: "",
    barcode: "",
    updated_at: "2026-11-20T08:00:00Z",
  };
  const latest = {
    ...earlier,
    id: "latest",
    name: "Oat bowl",
    date: "2026-11-23",
    servings: 1.5,
    calories: 375,
    protein_g: 15,
    carbs_g: 51,
    fat_g: 9,
  };
  const history = [earlier, latest];
  const { items } = await estimateDescription("my usual oat bowl", history);
  assert.equal(items[0].servings, 1.5);
  assert.equal(items[0].food.calories, 250);
  assert.match(items[0].assumption, /2026-11-23/);
  const repeated = await estimateDescription("my usual breakfast", history);
  assert.equal(repeated.items.length, 1);
  assert.equal(repeated.items[0].food.id, "history-latest");
});

test("keeps mixed numeric amounts together", async () => {
  const { items, unmatched } = await estimateDescription(
    "one and a half cups of cooked white rice and ½ cup of cooked lentils",
    [],
  );
  assert.deepEqual(
    items.map((i) => i.servings),
    [1.5, 0.5],
  );
  assert.deepEqual(unmatched, []);
});

test("uses named typical recipes, scales their reference portions, and keeps unresolved sides", async () => {
  const result = await estimateDescription(
    "a slice of pizza, two grilled cheese sandwiches, half a cup of spaghetti bolognese and fries with zesty mystery dip",
    [],
  );
  assert.deepEqual(
    result.items.map((i) => [i.food.name, i.servings]),
    [
      ["Pizza", 1],
      ["Grilled cheese sandwich", 2],
      ["Spaghetti bolognese", 1 / 3],
      ["French fries", 1],
    ],
  );
  for (const item of result.items) {
    assert.match(item.assumption, /Typical recipe estimate/);
    assert.match(item.food.source, /typical recipe estimate/);
  }
  assert.deepEqual(result.unmatched, ["zesty mystery dip"]);
});

test("keeps compound dish names, unknown brands and specific toppings distinct", async () => {
  const result = await estimateDescription(
    "fish and chips and fries plus CosmicBrand pepperoni pizza and spicy soup dumplings",
    [],
  );
  assert.deepEqual(
    result.items.map((i) => i.food.name),
    ["Fish and chips", "French fries"],
  );
  assert.deepEqual(result.unmatched, [
    "cosmicbrand pepperoni pizza",
    "spicy soup dumplings",
  ]);
  assert.equal(
    (await estimateDescription("two dumplings", [])).items[0].food.id,
    "recipe-dumplings",
  );
  assert.equal(
    (await estimateDescription("chicken soup dumplings", [])).items.length,
    0,
  );
});

test("the entire reference menu is addressable by its exact dish name", async () => {
  const { dishKeys, dishDraft } = await tsImport(
    "../lib/dishes.ts",
    import.meta.url,
  );
  for (const key of dishKeys) {
    const r = await estimateDescription(dishDraft(key).label, []);
    assert.equal(r.items[0]?.food.id, "recipe-" + key, key);
  }
});
