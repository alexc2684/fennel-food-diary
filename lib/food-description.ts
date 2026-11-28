import { searchLocalFoods, type FoodResult } from "./foods";
import type { Entry } from "./diary";
import { dishDraft, dishKeys } from "./dishes";

export interface EstimatedFood {
  food: FoodResult;
  servings: number;
  assumption?: string;
}

export interface DescriptionEstimate {
  items: EstimatedFood[];
  unmatched: string[];
}

const words: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  quarter: 0.25,
};
const fractions: Record<string, string> = {
  "¼": " 1/4",
  "½": " 1/2",
  "¾": " 3/4",
  "⅓": " 1/3",
  "⅔": " 2/3",
  "⅛": " 1/8",
};
const quantityPattern = new RegExp(
  "^(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.\\d+|\\d+|" +
    Object.keys(words).join("|") +
    ")(?=\\b|\\s|$)",
  "i",
);

function quantity(text: string): { value: number; rest: string } | undefined {
  const source = text.replace(/[¼½¾⅓⅔⅛]/g, (char) => fractions[char]).trim();
  const match = source.match(quantityPattern);
  if (!match) return;
  let value = words[match[1]];
  if (value === undefined) {
    const parts = match[1].split(/\s+/);
    const fraction = parts[parts.length - 1].split("/");
    value =
      fraction.length === 2
        ? Number(fraction[0]) / Number(fraction[1])
        : Number(fraction[0]);
    if (parts.length === 2) value += Number(parts[0]);
  }
  return { value, rest: source.slice(match[0].length).trim() };
}

const units: Record<string, string> = {
  g: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kilogram: "kg",
  kilograms: "kg",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  cup: "cup",
  cups: "cup",
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  ml: "ml",
  milliliters: "ml",
  milliliter: "ml",
  "fl oz": "fl oz",
  "fluid ounces": "fl oz",
  "fluid ounce": "fl oz",
  portion: "serving",
  portions: "serving",
  serving: "serving",
  servings: "serving",
  bowl: "bowl",
  bowls: "bowl",
  plate: "plate",
  plates: "plate",
  side: "side",
  sides: "side",
  slice: "slice",
  slices: "slice",
  piece: "piece",
  pieces: "piece",
  container: "tray",
  containers: "tray",
  tray: "tray",
  trays: "tray",
};
const unitPattern = new RegExp(
  "^(" +
    Object.keys(units)
      .sort((a, b) => b.length - a.length)
      .join("|") +
    ")\\b\\.?\\s*",
);
const gramsPerUnit: Record<string, number> = {
  g: 1,
  kg: 1000,
  oz: 28.349523125,
  lb: 453.59237,
};
const milliliters: Record<string, number> = {
  ml: 1,
  tsp: 4.92892159,
  tbsp: 14.7867648,
  cup: 236.588237,
  "fl oz": 29.5735296,
};

function canonical(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Match a named dish as a whole. An unknown brand, topping or preparation stays
// visible for review instead of inheriting an unrelated packaged-food label.
const recipeNames = new Map<string, string>([
  ["fries", "french_fries"],
  ["grilled cheese", "grilled_cheese_sandwich"],
  ["burger", "hamburger"],
  ["cheese pizza", "pizza"],
  ["mac and cheese", "macaroni_and_cheese"],
  ["omelet", "omelette"],
  ["bolognese", "spaghetti_bolognese"],
  ["spaghetti with meat sauce", "spaghetti_bolognese"],
  ["doughnut", "donuts"],
  ["doughnuts", "donuts"],
  ["hotdog", "hot_dog"],
]);
for (const key of dishKeys) {
  const name = canonical(dishDraft(key).label);
  recipeNames.set(name, key);
  if (name.endsWith("s") && !name.endsWith("ss"))
    recipeNames.set(name.slice(0, -1), key);
  else recipeNames.set(name + (name.endsWith("ch") ? "es" : "s"), key);
}

function typicalRecipe(query: string): FoodResult | undefined {
  const key = recipeNames.get(canonical(query));
  if (!key) return;
  const { label, portion, protein, carbs, fat, calories } = dishDraft(key);
  const weight = portion.match(/\((\d+(?:\.\d+)?)\s*g\b/);
  return {
    id: "recipe-" + key,
    name: label,
    brand: "",
    portion,
    protein,
    carbs,
    fat,
    calories,
    servingGrams: weight ? Number(weight[1]) : undefined,
    source: "Fennel typical recipe estimate",
    sourceUrl: "",
  };
}

function fromHistory(row: Entry): FoodResult {
  // Diary nutrients are totals for the logged amount. Recover one base serving.
  const weight = row.portion.match(
    /(?:^|\()(\d+(?:\.\d+)?)\s*g(?:rams?)?(?:\)|$)/i,
  );
  return {
    id: "history-" + row.id,
    name: row.name,
    brand: "",
    portion: row.portion,
    calories: row.calories / row.servings,
    protein: row.protein_g / row.servings,
    carbs: row.carbs_g / row.servings,
    fat: row.fat_g / row.servings,
    source: row.source,
    sourceUrl: row.source_url,
    barcode: row.barcode || undefined,
    servingGrams: weight ? Number(weight[1]) : undefined,
  };
}

function foodQuery(text: string): string {
  return text
    .replace(/^of\s+/, "")
    .replace(/^(?:(?:a|an|the|my|usual|regular|normal|typical)\s+)+/g, "")
    .replace(/\bpork\s+(?:and|&)\s+ginger\b/g, "pork ginger")
    .replace(/\b(?:veggie|veggies)\b/g, "vegetable")
    .replace(/\bt[.]?j[.]?['’]?s?\b/g, "trader joes")
    .trim();
}

function servingsFor(
  food: FoodResult,
  amount: number,
  unit: string | undefined,
  name: string,
): number | undefined {
  if (unit === "serving") return amount;
  if (unit && gramsPerUnit[unit])
    return food.servingGrams
      ? (amount * gramsPerUnit[unit]) / food.servingGrams
      : undefined;
  const base = quantity(food.portion.toLowerCase());
  const label = base?.rest.split("(")[0].trim() || "";
  // Source portions can put the unit after a size descriptor ("1 large egg").
  const householdUnit = label
    .replace(/,/g, "")
    .split(/\s+/)
    .map((word) => units[word])
    .find(Boolean);
  if (unit && unit === householdUnit && base) return amount / base.value;
  if (unit && milliliters[unit]) {
    return base && householdUnit && milliliters[householdUnit]
      ? (amount * milliliters[unit]) / (base.value * milliliters[householdUnit])
      : undefined;
  }
  if (!unit && name === "toast" && householdUnit === "slice" && base)
    return amount / base.value;
  const counted = label.match(
    /\b(eggs?|avocados?|bananas?|apples?|dumplings?|almonds?|breasts?|slices?)\b/,
  )?.[0];
  if (
    base &&
    counted &&
    (unit === "piece" ||
      (!unit && canonical(name).includes(counted.replace(/s$/, ""))))
  ) {
    return amount / base.value;
  }
  if (!unit && base && food.id.startsWith("recipe-")) {
    const nameWords = canonical(name).split(" ");
    const countable = label.match(
      /\b(sandwich|burger|burrito|taco|wing|rib|ring|macaron|roll|chop|doughnut|omelette|steak|quesadilla|waffle|cupcake|churro)s?\b/,
    )?.[1];
    if (
      countable &&
      (nameWords.some((word) => word.startsWith(countable)) ||
        name === "grilled cheese")
    )
      return amount / base.value;
    if (
      /^\d*\s*(?:medium|small|large)(?:,|$)/.test(label) &&
      /^(?:pancakes?|cannoli|samosas?|scallops?)$/.test(name)
    )
      return amount / base.value;
  }
  // Whole servings are also the natural unit for a repeat of a named custom dish.
  if (!unit && food.id.startsWith("history-")) return amount;
  return undefined;
}

function stripPreamble(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(
      /^(?:for (?:breakfast|lunch|dinner|a snack)[,\s]+|i (?:also |just )?(?:had|ate|drank|finished)\s+|also\s+)+/,
      "",
    )
    .replace(/\s+for (?:breakfast|lunch|dinner|a snack)$/, "")
    .trim();
}

function matchClause(
  text: string,
  history: Entry[],
): EstimatedFood | string | undefined {
  const clause = stripPreamble(text);
  const parsed = quantity(clause);
  const rest = parsed ? parsed.rest.replace(/^(?:a|an)\s+/, "") : clause;
  const measure = rest.match(unitPattern);
  const query = foodQuery(measure ? rest.slice(measure[0].length) : rest);
  if (!query) return;
  const prior = history.find(
    (row) => canonical(foodQuery(row.name.toLowerCase())) === canonical(query),
  );
  let food: FoodResult | undefined;
  let assumption = "";
  let previousServings = 1;
  if (prior) {
    food = fromHistory(prior);
    previousServings = prior.servings;
    assumption = "Based on your entry from " + prior.date + ".";
  } else {
    const aliases: Record<string, string> = {
      toast: "whole wheat bread",
      "boiled eggs": "hard boiled egg",
      "boiled egg": "hard boiled egg",
    };
    const searchable = Object.hasOwn(aliases, query) ? aliases[query] : query;
    const size = searchable.match(/^(small|medium|large) (.+)$/);
    const recipe = typicalRecipe(query);
    const queryTerms = canonical(query).split(" ");
    const local = size
      ? searchLocalFoods(size[2]).filter((f) => f.portion.includes(size[1]))
      : searchLocalFoods(searchable);
    const found = recipe
      ? [recipe]
      : local.filter(
          (f) =>
            !f.brand ||
            canonical(f.brand)
              .split(" ")
              .every((term) => queryTerms.includes(term)) ||
            f.sku === query,
        );
    if (!found.length) return;
    if (found.length > 1)
      return (
        text +
        " — choose a food: " +
        found
          .slice(0, 3)
          .map((f) => f.name)
          .join(", ")
      );
    food = found[0];
    assumption = recipe
      ? "Typical recipe estimate using " + food.portion + " per serving."
      : "Using " +
        food.name.toLowerCase() +
        ", " +
        food.portion +
        " per serving.";
  }
  const servings =
    parsed || measure
      ? servingsFor(
          food,
          parsed?.value ?? 1,
          measure ? units[measure[1]] : undefined,
          query,
        )
      : previousServings;
  if (
    servings === undefined ||
    !Number.isFinite(servings) ||
    servings <= 0 ||
    servings > 1000
  )
    return;
  return { food, servings, assumption };
}

export async function estimateDescription(
  text: string,
  history: Entry[],
): Promise<DescriptionEstimate> {
  const items: EstimatedFood[] = [];
  const unmatched: string[] = [];
  const recent = [...history]
    .filter((row) => Number.isFinite(row.servings) && row.servings > 0)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.updated_at.localeCompare(a.updated_at),
    );
  const clean = stripPreamble(text)
    .replace(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) and (?:a |an |one )?(half|quarter)\b/g,
      (_, number: string, fraction: string) =>
        String((words[number] ?? Number(number)) + words[fraction]),
    )
    .replace(/\b(a half|a quarter)\b/g, (_, amount: string) => amount.slice(2))
    .replace(/\b(\d+(?:\.\d+)?)(kg|g|oz|lb|ml)\b/g, "$1 $2")
    .replace(/\b(pork)\s+(?:and|&)\s+(ginger)\b/g, "$1 $2");
  if (!clean) return { items, unmatched };
  if (clean.length > 2400) return { items, unmatched: [text] };
  function resolve(clause: string) {
    clause = clause.trim();
    if (!clause) return;
    const repeat = clause.match(
      /^(?:(?:my )?(?:last|usual|regular|typical)|same as (?:my )?last) (breakfast|lunch|dinner|snack)s?$/,
    );
    if (repeat) {
      const group = recent.filter((row) =>
        row.meal.toLowerCase().startsWith(repeat[1]),
      );
      if (group.length) {
        const date = group[0].date;
        for (const row of group.filter((r) => r.date === date)) {
          items.push({
            food: fromHistory(row),
            servings: row.servings,
            assumption: "Using your " + repeat[1] + " from " + date + ".",
          });
        }
        return;
      }
    }
    const result = matchClause(clause, recent);
    if (result && typeof result !== "string") {
      items.push(result);
      return;
    }
    const separators = Array.from(
      clause.matchAll(
        /\s+(?:and|with|plus|&)\s+|[,;+\n]+(?:\s*(?:and|plus)\s+)?/g,
      ),
    );
    if (separators.length) {
      // Keep a recognized compound dish together, such as "fish and chips and fries".
      let split = separators[0];
      for (const separator of separators.slice(0, 8).reverse()) {
        const candidate = matchClause(clause.slice(0, separator.index), recent);
        if (candidate && typeof candidate !== "string") {
          split = separator;
          break;
        }
      }
      const splitAt = split.index!;
      resolve(clause.slice(0, splitAt));
      resolve(clause.slice(splitAt + split[0].length));
      return;
    }
    unmatched.push(typeof result === "string" ? result : clause);
  }
  resolve(clean);
  return { items, unmatched };
}
