import { z } from "zod";

export const mealTypes = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;
export const methods = [
  "search",
  "manual",
  "voice",
  "photo",
  "description",
  "recent",
] as const;
const timestamp = z.string().datetime();
const number = z.number().finite().min(0).max(100000);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
  );
export const mealSchema = z.object({
  id: z.string().uuid(),
  date,
  meal: z.enum(mealTypes),
  name: z.string().trim().min(1).max(200),
  portion: z.string().trim().min(1).max(160),
  servings: z.number().finite().positive().max(1000),
  calories: number,
  protein_g: number,
  carbs_g: number,
  fat_g: number,
  source: z.string().max(200),
  source_url: z.union([
    z.literal(""),
    z
      .string()
      .url()
      .max(600)
      .regex(/^https:\/\//),
  ]),
  barcode: z.string().max(40),
  entry_method: z.enum(methods),
  updated_at: timestamp,
});
export const goalSchema = z.object({
  id: z.literal("daily"),
  calories: number.positive(),
  protein_g: number.positive(),
  carbs_g: number.positive(),
  fat_g: number.positive(),
  updated_at: timestamp,
});
export type Entry = z.infer<typeof mealSchema>;
export type Goals = z.infer<typeof goalSchema>;
export type MealType = Entry["meal"];
export type Method = Entry["entry_method"];
export type State = {
  meals: Entry[];
  goals: Goals | null;
  sheetUrl: string | null;
  pairing?: boolean;
};
export const initialGoals = {
  calories: 2000,
  protein_g: 100,
  carbs_g: 250,
  fat_g: 67,
};
export const emptyState: State = { meals: [], goals: null, sheetUrl: null };
export const mutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("meal"),
    record: mealSchema,
    expected: timestamp.nullable(),
  }),
  z.object({
    action: z.literal("goals"),
    record: goalSchema,
    expected: timestamp.nullable(),
  }),
  z.object({
    action: z.literal("delete"),
    id: z.string().uuid(),
    expected: timestamp,
  }),
]);
export type Mutation = z.infer<typeof mutationSchema>;
export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function shiftDay(day: string, days: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + days);
  return dayKey(d);
}
export function totals(rows: Entry[]) {
  return rows.reduce(
    (n, r) => ({
      calories: n.calories + r.calories,
      protein_g: n.protein_g + r.protein_g,
      carbs_g: n.carbs_g + r.carbs_g,
      fat_g: n.fat_g + r.fat_g,
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  );
}
export function num(n: number) {
  return Math.round(n).toLocaleString("en-US");
}
