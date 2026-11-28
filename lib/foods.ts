/** All nutrients describe one displayed portion. Energy is kcal; macros are grams. */
export interface FoodNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface FoodResult extends FoodNutrition {
  id: string;
  name: string;
  brand: string;
  portion: string;
  servingGrams?: number;
  sku?: string;
  barcode?: string;
  source: string;
  sourceUrl: string;
}

export interface FoodSearch {
  items: FoodResult[];
  warning?: string;
}

function multiply(nutrients: FoodNutrition, amount: number): FoodNutrition {
  return {
    calories: nutrients.calories * amount,
    protein: nutrients.protein * amount,
    carbs: nutrients.carbs * amount,
    fat: nutrients.fat * amount,
  };
}

export function scaleFood(
  food: FoodNutrition,
  servings: number,
): FoodNutrition {
  if (!Number.isFinite(servings) || servings <= 0) {
    throw new RangeError("Enter a positive number of servings.");
  }
  const total = multiply(food, servings);
  return {
    calories: Math.round(total.calories),
    protein: Math.round(total.protein * 10) / 10,
    carbs: Math.round(total.carbs * 10) / 10,
    fat: Math.round(total.fat * 10) / 10,
  };
}

function dumplings(
  sku: string,
  name: string,
  portion: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
): FoodResult {
  return {
    id: "tj-" + sku,
    sku,
    name,
    brand: "Trader Joe’s",
    portion,
    servingGrams: 170,
    calories,
    protein,
    carbs,
    fat,
    source: "Trader Joe’s",
    sourceUrl: "https://www.traderjoes.com/home/products/pdp/" + sku,
  };
}

// The final four arguments are the SR Legacy record's values per 100 g.
// Weights come from the foodPortions entry for the stated household measure.
function staple(
  fdcId: number,
  name: string,
  measure: string,
  grams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
): FoodResult {
  return {
    id: "fdc-" + fdcId,
    name,
    brand: "",
    portion: measure + " (" + grams + " g)",
    servingGrams: grams,
    source: "USDA FoodData Central",
    sourceUrl: "https://fdc.nal.usda.gov/food-details/" + fdcId + "/nutrients",
    ...multiply({ calories, protein, carbs, fat }, grams / 100),
  };
}

const catalog: FoodResult[] = [
  dumplings(
    "054988",
    "Steamed chicken soup dumplings",
    "6 dumplings (170 g)",
    250,
    16,
    29,
    7,
  ),
  dumplings(
    "065259",
    "Steamed pork & ginger soup dumplings",
    "1 tray (170 g)",
    270,
    14,
    30,
    10,
  ),
  dumplings(
    "078424",
    "Steamed vegetable soup dumplings",
    "1 tray (170 g)",
    230,
    4,
    36,
    9,
  ),
  staple(173424, "Hard-boiled egg", "1 large egg", 50, 155, 12.58, 1.12, 10.61),
  staple(173944, "Banana", "1 medium banana", 118, 89, 1.09, 22.84, 0.33),
  staple(171477, "Roasted chicken breast", "½ breast", 86, 165, 31.02, 0, 3.57),
  staple(168878, "White rice, cooked", "1 cup", 158, 130, 2.69, 28.17, 0.28),
  staple(171705, "Avocado", "1 avocado", 201, 160, 2, 8.53, 14.66),
  staple(172688, "Whole wheat bread", "1 slice", 32, 252, 12.45, 42.71, 3.5),
  staple(
    171688,
    "Apple with skin",
    "1 medium apple",
    182,
    52,
    0.26,
    13.81,
    0.17,
  ),
  staple(173735, "Black beans, cooked", "1 cup", 172, 132, 8.86, 23.71, 0.54),
  staple(172475, "Firm tofu", "½ cup", 126, 144, 17.27, 2.78, 8.72),
  staple(170379, "Broccoli, raw", "1 chopped cup", 91, 34, 2.82, 6.64, 0.37),
  staple(175168, "Atlantic salmon, cooked", "3 oz", 85, 206, 22.1, 0, 12.35),
  staple(172421, "Lentils, cooked", "1 cup", 198, 116, 9.02, 20.13, 0.38),
  staple(
    172470,
    "Smooth peanut butter",
    "2 tbsp",
    32,
    598,
    22.21,
    22.31,
    51.36,
  ),
  staple(171413, "Olive oil", "1 tbsp", 13.5, 884, 0, 0, 100),
  staple(170567, "Almonds", "23 almonds", 28.35, 579, 21.15, 21.55, 49.93),
];

function tokens(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/\btjs?\b/g, "trader joes")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));
}

export function searchLocalFoods(query: string): FoodResult[] {
  const normalized = tokens(query);
  if (!normalized.length) return [];
  return catalog.filter((food) => {
    if (food.sku && food.sku === query.trim().padStart(6, "0")) return true;
    const terms = tokens(food.brand + " " + food.name);
    return normalized.every((word) =>
      terms.some((term) => term.startsWith(word)),
    );
  });
}

type RecordValue = Record<string, unknown>;
function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function numeric(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim()))
    return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function readNutrients(
  data: RecordValue,
  basis: "serving" | "100g",
): FoodNutrition | undefined {
  const amount = (key: string) => numeric(data[key + "_" + basis]);
  const kj = amount("energy-kj") ?? amount("energy");
  const calories =
    amount("energy-kcal") ?? (kj === undefined ? undefined : kj / 4.184);
  const protein = amount("proteins");
  const carbs = amount("carbohydrates");
  const fat = amount("fat");
  if (
    calories === undefined ||
    protein === undefined ||
    carbs === undefined ||
    fat === undefined
  )
    return;
  return { calories, protein, carbs, fat };
}

function stringField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const gtin = /^(?:\d{8}|\d{12,14})$/;
const fields =
  "code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,no_nutrition_data";

export function normalizeProduct(data: unknown): FoodResult | undefined {
  if (
    !record(data) ||
    !record(data.nutriments) ||
    data.no_nutrition_data === "on"
  )
    return;
  const barcode = stringField(data.code, 20);
  const name =
    stringField(data.product_name_en, 160) ||
    stringField(data.product_name, 160);
  if (!gtin.test(barcode) || !name) return;

  const serving = stringField(data.serving_size, 96);
  const size = numeric(data.serving_quantity);
  const unit = stringField(data.serving_quantity_unit, 10).toLowerCase();
  // The API normalizes serving_quantity in grams or mL. Preserve the distinction
  // so 250 mL of a drink never becomes 250 g in a user's food log.
  const knownSize =
    size !== undefined && size > 0 && (unit === "g" || unit === "ml");
  const liquid =
    unit === "ml" ||
    (!unit && (data.product_quantity_unit === "ml" || /\bml\b/i.test(serving)));
  const measured = knownSize ? size + (unit === "ml" ? " mL" : " g") : "";
  let portion = serving || measured;
  let servingGrams = knownSize && unit === "g" ? size : undefined;
  let nutrition = portion
    ? readNutrients(data.nutriments, "serving")
    : undefined;
  if (!nutrition) {
    const base = readNutrients(data.nutriments, "100g");
    if (!base) return;
    if (knownSize) {
      nutrition = multiply(base, size / 100);
    } else {
      portion = liquid ? "100 mL" : "100 g";
      servingGrams = liquid ? undefined : 100;
      nutrition = base;
    }
  }
  return {
    id: "off-" + barcode,
    name,
    brand: stringField(data.brands, 120),
    portion,
    servingGrams,
    barcode,
    ...nutrition,
    source: "Open Food Facts",
    sourceUrl: "https://world.openfoodfacts.org/product/" + barcode,
  };
}

async function fetchJson(url: URL, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url.toString(), {
    signal,
    headers: {
      Accept: "application/json",
      "User-Agent": "FennelFoodDiary/1.0 (personal nutrition journal)",
    },
  });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error("Food lookup is unavailable.");
  return response.json();
}

async function productByCode(
  code: string,
  signal: AbortSignal,
): Promise<FoodResult | undefined> {
  const url = new URL(
    "https://world.openfoodfacts.org/api/v2/product/" + code + ".json",
  );
  url.searchParams.set("fields", fields);
  const data = await fetchJson(url, signal);
  const food = record(data) ? normalizeProduct(data.product) : undefined;
  // A UPC-A may be stored as EAN-13 with a leading zero.
  return food?.barcode?.padStart(14, "0") === code.padStart(14, "0")
    ? food
    : undefined;
}

export async function searchFoods(input: string): Promise<FoodSearch> {
  const query = input.trim().slice(0, 120);
  const items = searchLocalFoods(query);
  if (
    query.length < 2 ||
    items.some((food) => food.sku && food.sku === query.padStart(6, "0"))
  )
    return { items };
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 6500);
  try {
    const digits = query.replace(/[\s-]/g, "");
    if (gtin.test(digits)) {
      const found = await productByCode(digits, timeout.signal);
      return { items: found ? [found] : [] };
    }
    if (/^\d+$/.test(digits)) return { items };

    // Search-a-licious indexes names and barcodes; complete nutrition comes
    // from Product Opener's barcode endpoint. Limit fanout for rate limits.
    const url = new URL("https://search.openfoodfacts.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("page_size", "5");
    url.searchParams.set("fields", "code");
    const data = await fetchJson(url, timeout.signal);
    if (!record(data) || !Array.isArray(data.hits))
      throw new Error("Food search is unavailable.");
    const codes = new Set<string>();
    for (const hit of data.hits.slice(0, 5)) {
      if (record(hit) && typeof hit.code === "string" && gtin.test(hit.code))
        codes.add(hit.code);
    }
    let incomplete = false;
    const results = await Promise.all(
      Array.from(codes, async (code) => {
        try {
          return await productByCode(code, timeout.signal);
        } catch {
          incomplete = true;
        }
      }),
    );
    const foods = results.filter(
      (food): food is FoodResult => food !== undefined,
    );
    return {
      items: [...items, ...foods],
      ...(incomplete
        ? { warning: "Some product labels could not be loaded." }
        : {}),
    };
  } catch {
    return {
      items,
      warning:
        "Open Food Facts is unavailable. You can use the built-in foods or enter a label manually.",
    };
  } finally {
    clearTimeout(timer);
  }
}
