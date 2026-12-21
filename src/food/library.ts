// Food database and portion maths — a port of data/food/FoodLibrary.kt, NutritionRepository.kt and FoodMath.kt.
// All nutrition values of a FoodSpec are per 100 g (per 100 ml for drinks).
import type { FoodRow, MyFoodRow } from "../model";

export interface FoodUnit { name: string; grams: number }

export interface FoodSpec {
  /** "lib:<normalized name>", "my:<id>" or "" (ad-hoc, e.g. an old diary entry). */
  ref: string;
  name: string;
  category: string;
  kcal100: number;
  p100: number;
  f100: number;
  c100: number;
  units: FoodUnit[];
  liquid: boolean;
  aliases: string[];
}

/** One dish as estimated by the AI (or typed by hand): values for the whole portion. */
export interface FoodItem { name: string; grams: number; kcal: number; proteinG: number; fatG: number; carbsG: number }

export interface Totals { kcal: number; protein: number; fat: number; carbs: number }

export type Meal = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
export const MEALS: Meal[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
export const MEAL_LABEL: Record<Meal, string> = { BREAKFAST: "Завтрак", LUNCH: "Обед", DINNER: "Ужин", SNACK: "Перекус" };
/** «В обед добавлено…» */
export const MEAL_TO: Record<Meal, string> = { BREAKFAST: "завтрак", LUNCH: "обед", DINNER: "ужин", SNACK: "перекус" };
export const parseMeal = (s: string): Meal => (MEALS.includes(s as Meal) ? (s as Meal) : "SNACK");

export function mealByHour(h: number): Meal {
  if (h >= 4 && h <= 10) return "BREAKFAST";
  if (h >= 11 && h <= 15) return "LUNCH";
  if (h >= 16 && h <= 17) return "SNACK";
  if (h >= 18 && h <= 21) return "DINNER";
  return "SNACK";
}

export const baseUnit = (s: { liquid: boolean }) => (s.liquid ? "мл" : "г");
export const defaultUnit = (s: FoodSpec): FoodUnit | null => s.units[0] ?? null;
export const unitOf = (s: FoodSpec, name: string | null | undefined) => s.units.find((u) => u.name === name) ?? null;

// ---------------------------------------------------------------- numbers

/** Kotlin roundToInt: halves go up. */
const ri = (v: number) => Math.round(v);
export const round1 = (d: number) => Math.round(d * 10) / 10;

/** «1,5» / «2» — Russian decimal comma, one digit. */
export function fmt1(d: number): string {
  const r = round1(d);
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

/** The amount field: «1,5», «150». */
export const fmtAmount = fmt1;

/** Value for an input box (dot or comma both accepted when read back). */
export function fmtInput(d: number): string {
  const r = round1(d);
  return Number.isInteger(r) ? String(r) : String(r).replace(".", ",");
}

export function num(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

// ---------------------------------------------------------------- portions

export const gramsOf = (unit: FoodUnit | null, amount: number) => (unit ? amount * unit.grams : amount);

export function totals(spec: Pick<FoodSpec, "kcal100" | "p100" | "f100" | "c100">, grams: number): Totals {
  return {
    kcal: ri((spec.kcal100 * grams) / 100),
    protein: round1((spec.p100 * grams) / 100),
    fat: round1((spec.f100 * grams) / 100),
    carbs: round1((spec.c100 * grams) / 100),
  };
}

/** Per-100 values from a portion's totals. */
export function per100(grams: number, kcal: number, p: number, f: number, c: number): [number, number, number, number] | null {
  if (grams <= 0) return null;
  const k = 100 / grams;
  return [kcal * k, p * k, f * k, c * k];
}

/** −/+ step: whole units, ½ for big portions; 10 g / 50 ml for grams. */
export function step(unit: FoodUnit | null, liquid: boolean): number {
  if (!unit) return liquid ? 50 : 10;
  return unit.grams >= 150 ? 0.5 : 1;
}

/** Same weight in another unit, rounded to ½ (at least ½). */
export const convert = (grams: number, to: FoodUnit) => Math.max(1, ri((grams / to.grams) * 2)) / 2;

export function quickAmounts(unit: FoodUnit | null, liquid: boolean): number[] {
  if (!unit && liquid) return [100, 200, 250, 330, 500];
  if (!unit) return [50, 100, 150, 200, 300];
  if (unit.grams >= 150) return [0.5, 1, 1.5, 2];
  return [1, 2, 3, 4, 5];
}

/** «2 шт · 110 г» / «300 г» / «порция». */
export function portionLabel(unit: string | null | undefined, amount: number | null | undefined, grams: number | null | undefined, liquid = false): string {
  const base = liquid ? "мл" : "г";
  if (unit != null && amount != null) return `${fmtAmount(amount)} ${unit}` + (grams != null ? ` · ${fmt1(grams)} ${base}` : "");
  if (grams != null) return `${fmt1(grams)} ${base}`;
  return "порция";
}

export function sumTotals(list: { kcal: number; protein: number; fat: number; carbs: number }[]): Totals {
  const t = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  for (const e of list) { t.kcal += e.kcal; t.protein += e.protein; t.fat += e.fat; t.carbs += e.carbs; }
  return t;
}

export function itemTotals(items: FoodItem[]): Totals {
  return sumTotals(items.map((i) => ({ kcal: i.kcal, protein: i.proteinG, fat: i.fatG, carbs: i.carbsG })));
}

/** Rescales calories and macros of [base] to a new weight (FoodMath.scaleToGrams). */
export function scaleToGrams(base: FoodItem, grams: number): FoodItem {
  if (base.grams <= 0) return { ...base, grams };
  const k = grams / base.grams;
  return { ...base, grams, kcal: ri(base.kcal * k), proteinG: round1(base.proteinG * k), fatG: round1(base.fatG * k), carbsG: round1(base.carbsG * k) };
}

/** Several items as one dish (to save a whole AI meal as a favourite). */
export function combine(name: string, items: FoodItem[]): FoodItem {
  const s = (f: (i: FoodItem) => number) => items.reduce((a, i) => a + f(i), 0);
  return { name, grams: s((i) => i.grams), kcal: s((i) => i.kcal), proteinG: s((i) => i.proteinG), fatG: s((i) => i.fatG), carbsG: s((i) => i.carbsG) };
}

/** Item (portion values) → per-100 product with «порция» = its weight. */
export function specOfItem(i: FoodItem): FoodSpec {
  const per = per100(i.grams, i.kcal, i.proteinG, i.fatG, i.carbsG);
  if (!per) return spec("", i.name, "Моё", i.kcal, i.proteinG, i.fatG, i.carbsG, [{ name: "порция", grams: 100 }]);
  return spec("", i.name, "Моё", per[0], per[1], per[2], per[3], [{ name: "порция", grams: round1(i.grams) }]);
}

export function spec(ref: string, name: string, category: string, kcal100: number, p100: number, f100: number, c100: number, units: FoodUnit[] = [], liquid = false, aliases: string[] = []): FoodSpec {
  return { ref, name, category, kcal100, p100, f100, c100, units, liquid, aliases };
}

// ---------------------------------------------------------------- the library

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export const libRef = (name: string) => "lib:" + normalize(name);

export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** 3 = exact word, 2 = word prefix, 1 = substring or one typo, 0 = no match. */
export function tokenScore(t: string, w: string): number {
  if (w === t) return 3;
  if (w.startsWith(t)) return 2;
  if (t.length >= 3 && w.includes(t)) return 1;
  if (t.length >= 4 && w.length >= t.length && editDistance(t, w.slice(0, t.length)) <= 1) return 1;
  if (t.length >= 5 && Math.abs(w.length - t.length) <= 1 && editDistance(t, w) <= 1) return 1;
  return 0;
}

/** «шт=55,ст.л.=25» (+ bare «мл» marks a drink). */
export function decodeUnits(s: string): { units: FoodUnit[]; liquid: boolean } {
  const tokens = s.split(",").map((t) => t.trim()).filter(Boolean);
  const units: FoodUnit[] = [];
  for (const u of tokens) {
    const eq = u.lastIndexOf("=");
    if (eq <= 0) continue;
    const g = Number(u.slice(eq + 1));
    if (Number.isFinite(g) && u.slice(eq + 1).trim() !== "") units.push({ name: u.slice(0, eq).trim(), grams: g });
  }
  return { units, liquid: tokens.includes("мл") };
}

export function encodeUnits(units: FoodUnit[], liquid: boolean): string {
  return [...units.map((u) => `${u.name}=${kotlinDouble(round1(u.grams))}`), ...(liquid ? ["мл"] : [])].join(",");
}

/** Kotlin prints doubles as «55.0» — keep the stored text identical to Android's. */
const kotlinDouble = (d: number) => (Number.isInteger(d) ? d.toFixed(1) : String(d));

/** name|category|kcal|p|f|c|units|aliases */
export function parseLibrary(text: string): FoodSpec[] {
  const out: FoodSpec[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const c = line.split("|");
    if (c.length < 6) continue;
    const kcal = numOrNull(c[2]);
    if (kcal == null) continue;
    const { units, liquid } = decodeUnits(c[6] ?? "");
    const s = spec(libRef(c[0]), c[0].trim(), c[1].trim(), kcal, numOrNull(c[3]) ?? 0, numOrNull(c[4]) ?? 0, numOrNull(c[5]) ?? 0, units, liquid,
      (c[7] ?? "").split(",").map((a) => a.trim()).filter(Boolean));
    if (seen.has(s.ref)) continue;
    seen.add(s.ref);
    out.push(s);
  }
  return out;
}

function numOrNull(s: string | undefined): number | null {
  if (s == null || s.trim() === "") return null;
  const v = Number(s.trim());
  return Number.isFinite(v) ? v : null;
}

interface Indexed { name: string; nameWords: string[]; words: string[] }

function indexOf(s: FoodSpec): Indexed {
  const name = normalize(s.name);
  const nameWords = name.split(" ").filter(Boolean);
  const aliasWords = s.aliases.flatMap((a) => normalize(a).split(" ")).filter(Boolean);
  return { name, nameWords, words: [...new Set([...nameWords, ...aliasWords])] };
}

export class FoodLibrary {
  private readonly byRefMap = new Map<string, FoodSpec>();
  private readonly index: [FoodSpec, Indexed][];
  /** File order = commonness within a group. */
  private readonly order = new Map<string, number>();

  constructor(readonly items: FoodSpec[]) {
    items.forEach((s, i) => { this.byRefMap.set(s.ref, s); this.order.set(s.ref, i); });
    this.index = items.map((s) => [s, indexOf(s)]);
  }

  byRef(ref: string): FoodSpec | null {
    return this.byRefMap.get(ref) ?? null;
  }

  /** Exact name (or exact alias) match, ignoring case and «ё». */
  findExact(name: string): FoodSpec | null {
    const n = normalize(name);
    if (!n) return null;
    return this.byRefMap.get("lib:" + n) ?? this.items.find((s) => s.aliases.some((a) => normalize(a) === n)) ?? null;
  }

  /** Library plus [extra] (the user's own products, ranked higher); [boost] = how often each ref was eaten. */
  search(query: string, extra: FoodSpec[] = [], boost: Map<string, number> = new Map(), limit = 40): FoodSpec[] {
    const q = normalize(query);
    const tokens = q.split(" ").filter(Boolean);
    if (!tokens.length) return [];
    const all: [FoodSpec, Indexed][] = [...extra.map((s) => [s, indexOf(s)] as [FoodSpec, Indexed]), ...this.index];
    const scored: [FoodSpec, number][] = [];
    outer: for (const [s, idx] of all) {
      let score = 0;
      for (const t of tokens) {
        let best = 0;
        for (const w of idx.words) best = Math.max(best, tokenScore(t, w));
        if (best === 0) continue outer;
        score += best;
      }
      if (idx.name.startsWith(q)) score += 3;
      if (tokens.every((t) => idx.nameWords.some((w) => w.startsWith(t)))) score += 1;
      if (s.ref.startsWith("my:")) score += 2;
      score += Math.min(boost.get(s.ref) ?? 0, 10) * 0.3;
      score -= (this.order.get(s.ref) ?? 0) / 10_000;
      scored.push([s, score]);
    }
    // Stable sort, highest first (as Kotlin's sortedByDescending).
    scored.sort((a, b) => b[1] - a[1]);
    const seen = new Set<string>();
    const out: FoodSpec[] = [];
    for (const [s] of scored) {
      const key = s.ref || s.name;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
      if (out.length >= limit) break;
    }
    return out;
  }
}

let libraryPromise: Promise<FoodLibrary> | null = null;

/** Loads the built-in database (its files are separate chunks, fetched once and then kept offline). */
export function loadLibrary(): Promise<FoodLibrary> {
  if (!libraryPromise) {
    const files = import.meta.glob("./data/*.tsv", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
    libraryPromise = Promise.all(Object.keys(files).sort().map((k) => files[k]()))
      .then((texts) => new FoodLibrary(parseLibrary(texts.join("\n"))))
      .catch((e) => { libraryPromise = null; throw e; });
  }
  return libraryPromise;
}

// ---------------------------------------------------------------- recipes and own foods

export interface Ingredient { name: string; grams: number; kcal100: number; p100: number; f100: number; c100: number; ref: string }
export interface RecipeData { ingredients: Ingredient[]; cookedGrams: number | null; portionGrams: number | null }

export function readRecipe(json: string | null | undefined): RecipeData | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json);
    return {
      ingredients: (o.ingredients ?? []).map((i: any) => ({
        name: String(i.name ?? ""), grams: +i.grams || 0, kcal100: +i.kcal100 || 0, p100: +i.p100 || 0, f100: +i.f100 || 0, c100: +i.c100 || 0, ref: String(i.ref ?? ""),
      })),
      cookedGrams: typeof o.cookedGrams === "number" ? o.cookedGrams : null,
      portionGrams: typeof o.portionGrams === "number" ? o.portionGrams : null,
    };
  } catch {
    return null;
  }
}

/** Same JSON as kotlinx.serialization writes (defaults left out). */
export function writeRecipe(r: RecipeData): string {
  const o: Record<string, unknown> = {};
  if (r.ingredients.length) o.ingredients = r.ingredients.map((i) => ({ name: i.name, grams: i.grams, kcal100: i.kcal100, p100: i.p100, f100: i.f100, c100: i.c100, ...(i.ref ? { ref: i.ref } : {}) }));
  if (r.cookedGrams != null) o.cookedGrams = r.cookedGrams;
  if (r.portionGrams != null) o.portionGrams = r.portionGrams;
  return JSON.stringify(o);
}

export const rawGrams = (r: RecipeData) => r.ingredients.reduce((a, i) => a + i.grams, 0);
export const totalGrams = (r: RecipeData) => (r.cookedGrams != null && r.cookedGrams > 0 ? r.cookedGrams : rawGrams(r));

/** Per 100 g of the cooked dish. */
export function recipePer100(r: RecipeData): [number, number, number, number] {
  const g = totalGrams(r);
  if (!(g > 0)) return [0, 0, 0, 0];
  const sum = (f: (i: Ingredient) => number) => (r.ingredients.reduce((a, i) => a + (f(i) * i.grams) / 100, 0) * 100) / g;
  return [sum((i) => i.kcal100), sum((i) => i.p100), sum((i) => i.f100), sum((i) => i.c100)];
}

/** The user's product / favourite / recipe as a portionable food (MyFoodEntity.toSpec). */
export function mySpec(f: MyFoodRow): FoodSpec {
  const { units, liquid } = decodeUnits(f.units);
  const r = readRecipe(f.recipe);
  const pg = r?.portionGrams;
  const all = pg != null && !units.some((u) => u.name === "порция") ? [{ name: "порция", grams: pg }, ...units] : units;
  return spec(`my:${f.id}`, f.name, f.recipe != null ? "Рецепт" : "Моё", f.kcal100, f.p100, f.f100, f.c100, all, liquid);
}

/** A diary entry as a portionable food (library / own units when known). */
export function specOfEntry(e: FoodRow, lib: FoodLibrary | null, my: Map<string, FoodSpec>): FoodSpec {
  if (e.foodRef) {
    const found = lib?.byRef(e.foodRef) ?? my.get(e.foodRef);
    if (found) return found;
  }
  const units = e.unit != null && e.unitGrams != null ? [{ name: e.unit, grams: e.unitGrams }] : [];
  if (e.kcal100 != null) return spec(e.foodRef ?? "", e.name, "", e.kcal100, e.p100 ?? 0, e.f100 ?? 0, e.c100 ?? 0, units);
  // Old entry without weight: «порция» = the whole entry (nominal 100 g).
  return spec("", e.name, "", e.kcal, e.protein, e.fat, e.carbs, [{ name: "порция", grams: 100 }]);
}

export interface PortionState { spec: FoodSpec; unit: FoodUnit | null; amount: number; editing?: FoodRow; forRecipe?: boolean }

export const freshPortion = (s: FoodSpec): PortionState => ({ spec: s, unit: defaultUnit(s), amount: defaultUnit(s) ? 1 : 100 });

/** A diary entry as «tap to log again / edit» state: same food, same unit and amount. */
export function stateOf(e: FoodRow, lib: FoodLibrary | null, my: Map<string, FoodSpec>): PortionState {
  const s = specOfEntry(e, lib, my);
  const u = unitOf(s, e.unit);
  if (u) return { spec: s, unit: u, amount: e.amount ?? 1 };
  if (e.grams != null && e.kcal100 != null) return { spec: s, unit: null, amount: e.grams };
  if (defaultUnit(s) && e.kcal100 == null) return { spec: s, unit: defaultUnit(s), amount: 1 };
  return { spec: s, unit: null, amount: e.grams ?? 100 };
}

export function sourceOf(s: FoodSpec): string {
  if (s.ref.startsWith("lib:")) return "LIBRARY";
  if (s.category === "Рецепт") return "RECIPE";
  if (s.ref.startsWith("my:")) return "MY";
  return "MANUAL";
}

/** Diary entry for [amount] [unit] of [s] (without an id). */
export function entryFor(day: number, meal: Meal, s: FoodSpec, unit: FoodUnit | null, amount: number, source: string, now = Date.now()): Omit<FoodRow, "id"> {
  const grams = gramsOf(unit, amount);
  const t = totals(s, grams);
  return {
    epochDay: day, createdAt: now, meal, name: s.name, grams: round1(grams), kcal: t.kcal, protein: t.protein, fat: t.fat, carbs: t.carbs, source,
    kcal100: s.kcal100, p100: s.p100, f100: s.f100, c100: s.c100, unit: unit?.name ?? null, unitGrams: unit?.grams ?? null, amount, foodRef: s.ref || null,
  };
}

/** AI estimates and manual portions: per-100 values derived from the portion when grams are known. */
export function entryOfItem(day: number, meal: Meal, it: FoodItem, source: string, now: number): Omit<FoodRow, "id"> {
  const g = it.grams > 0 ? it.grams : null;
  const per = g != null ? per100(g, it.kcal, it.proteinG, it.fatG, it.carbsG) : null;
  return {
    epochDay: day, createdAt: now, meal, name: it.name.trim() || "Без названия", grams: g, kcal: it.kcal, protein: it.proteinG, fat: it.fatG, carbs: it.carbsG, source,
    kcal100: per?.[0] ?? null, p100: per?.[1] ?? null, f100: per?.[2] ?? null, c100: per?.[3] ?? null, unit: null, unitGrams: null, amount: g, foodRef: null,
  };
}

/** «ИИ», «ИИ по фото», «рецепт». */
export function sourceMark(source: string): string | null {
  if (source === "AI_TEXT") return "ИИ";
  if (source === "AI_PHOTO") return "ИИ по фото";
  if (source === "RECIPE") return "рецепт";
  return null;
}

// ---------------------------------------------------------------- AI results

export interface DraftItem { item: FoodItem; base: FoodItem; selected: boolean; libRef: string | null }

/** When the AI names a dish exactly as in the library, take the library's per-100 values with the AI's grams. */
export function matchLibrary(items: FoodItem[], lib: FoodLibrary | null): DraftItem[] {
  return items.map((i) => {
    const s = lib?.findExact(i.name);
    if (!s || i.grams <= 0) return { item: i, base: i, selected: true, libRef: null };
    const t = totals(s, i.grams);
    const item = { ...i, name: s.name, kcal: t.kcal, proteinG: t.protein, fatG: t.fat, carbsG: t.carbs };
    return { item, base: item, selected: true, libRef: s.ref };
  });
}

/** «Изменено: Гречка 200 → 150 г. Добавлено: Сметана. Убрано: Сахар. Итого: 500 → 420 ккал» */
export function describeChanges(old: FoodItem[], now: FoodItem[]): string {
  const key = (i: FoodItem) => normalize(i.name);
  const oldMap = new Map(old.map((i) => [key(i), i]));
  const newMap = new Map(now.map((i) => [key(i), i]));
  const changed: string[] = [];
  for (const n of now) {
    const o = oldMap.get(key(n));
    if (!o) continue;
    if (Math.abs(o.grams - n.grams) >= 1) changed.push(`${n.name} ${fmt1(o.grams)} → ${fmt1(n.grams)} г`);
    else if (o.kcal !== n.kcal) changed.push(`${n.name} ${o.kcal} → ${n.kcal} ккал`);
  }
  const added = now.filter((i) => !oldMap.has(key(i))).map((i) => i.name);
  const removed = old.filter((i) => !newMap.has(key(i))).map((i) => i.name);
  const oldK = old.reduce((a, i) => a + i.kcal, 0);
  const newK = now.reduce((a, i) => a + i.kcal, 0);
  return [
    changed.length ? "Изменено: " + changed.join(", ") : null,
    added.length ? "Добавлено: " + added.join(", ") : null,
    removed.length ? "Убрано: " + removed.join(", ") : null,
    oldK !== newK ? `Итого: ${oldK} → ${newK} ккал` : null,
  ].filter(Boolean).join(". ");
}

/** Recent and frequent foods from the diary (the last portion of each). */
export function history(food: FoodRow[], lib: FoodLibrary | null, my: Map<string, FoodSpec>, today: number): { recent: PortionState[]; frequent: PortionState[] } {
  const recentRows = [...food].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).slice(0, 400);
  const key = (e: FoodRow) => e.foodRef ?? "name:" + e.name.toLowerCase();
  const seen = new Set<string>();
  const recent: PortionState[] = [];
  for (const e of recentRows) {
    if (seen.has(key(e))) continue;
    seen.add(key(e));
    recent.push(stateOf(e, lib, my));
    if (recent.length >= 25) break;
  }
  const groups = new Map<string, FoodRow[]>();
  for (const e of recentRows) {
    if (e.epochDay < today - 90) continue;
    const g = groups.get(key(e)) ?? [];
    g.push(e);
    groups.set(key(e), g);
  }
  const frequent = [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length).slice(0, 25).map((g) => stateOf(g[0], lib, my));
  return { recent, frequent };
}

/** How often each library / own food was eaten (search ranks them higher). */
export function boostOf(food: FoodRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of food) if (e.foodRef) m.set(e.foodRef, (m.get(e.foodRef) ?? 0) + 1);
  return m;
}
