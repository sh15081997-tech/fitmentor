// State and actions of the «Питание» tab — a port of ui/food/FoodViewModel.kt.
// One object per open tab; every change calls [changed] so the screen re-renders.
import { AiError, type AiSettings } from "../../ai/client";
import * as foodAi from "../../ai/food";
import type { LabelReading, NutritionReview } from "../../ai/food";
import { parseProvider } from "../../ai/providers";
import { baseAnalysis } from "../../calc/nutrition";
import { stateLabel } from "../../calc/women";
import { dateOf, epochDay, shortDate } from "../../dates";
import {
  type DraftItem, type FoodItem, type FoodLibrary, type FoodSpec, type FoodUnit, type Ingredient, type Meal, type PortionState, type RecipeData,
  MEAL_LABEL, combine, describeChanges, encodeUnits, entryFor, entryOfItem, fmt1, fmtInput, freshPortion, gramsOf, loadLibrary, matchLibrary,
  mealByHour, mySpec, num, parseMeal, readRecipe, recipePer100, round1, sourceOf, specOfItem, stateOf, totals, writeRecipe,
} from "../../food/library";
import { OfflineError, lookupBarcode } from "../../food/off";
import { loadPhoto, type Photo } from "../../food/photo";
import { labelOf, DIET_TYPE, GOALS, SEX } from "../../options";
import type { FoodRow, MyFoodRow } from "../../model";
import {
  addFood, addFoodQuery, addGlass, analysisOf, deleteFood, deleteMyFood, getState, profileOf, removeLastGlass, saveMyFood, touchMyFood, updateFood,
} from "../../store";

export type AddMode = "SEARCH" | "TEXT" | "PHOTO" | "MANUAL";
export type ListTab = "RECENT" | "FREQUENT" | "FAVORITES" | "RECIPES";
export const LIST_TABS: [ListTab, string][] = [["RECENT", "Недавние"], ["FREQUENT", "Частые"], ["FAVORITES", "Избранное"], ["RECIPES", "Рецепты"]];

export interface ChatLine { fromUser: boolean; text: string }

export type AiState =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "review"; items: DraftItem[]; comment: string; source: string; origin: string; chat: ChatLine[]; refining: boolean }
  | { kind: "error"; message: string };

export type BarcodeState =
  | { kind: "scan" }
  | { kind: "loading"; code: string }
  | { kind: "notFound"; code: string; offline: boolean }
  | { kind: "label"; code: string; reading: LabelReading | null; running: boolean; error: string | null }
  | { kind: "manual"; error: string | null };

export type ReviewState = { kind: "idle" } | { kind: "running" } | { kind: "done"; review: NutritionReview; days: number } | { kind: "error"; message: string };

export interface RecipeDraft { id: number; name: string; ingredients: Ingredient[]; cookedGrams: string; portionGrams: string }

export function recipeData(d: RecipeDraft): RecipeData {
  const pos = (s: string) => { const v = num(s); return v != null && v > 0 ? v : null; };
  return { ingredients: d.ingredients, cookedGrams: pos(d.cookedGrams), portionGrams: pos(d.portionGrams) };
}

export const aiSettings = (): AiSettings => ({ provider: parseProvider(getState().prefs.ai_provider), prefs: getState().prefs });

const humanError = (e: unknown) => (e instanceof AiError ? e.message : `Ошибка: ${(e as Error)?.message ?? e}`);

export class FoodVm {
  constructor(private readonly changed: () => void) {
    loadLibrary().then((l) => { this.library = l; this.changed(); }).catch(() => { this.libraryFailed = true; this.changed(); });
  }

  library: FoodLibrary | null = null;
  libraryFailed = false;

  // ---------------------------------------------------------------- diary
  date = epochDay();
  setDate(d: number) {
    const today = epochDay();
    this.date = Math.min(d, today);
    this.changed();
  }

  // ---------------------------------------------------------------- add screen
  /** Non-null while the «add food» screen is open. */
  addingMeal: Meal | null = null;
  mode: AddMode = "SEARCH";
  listTab: ListTab = "RECENT";
  query = "";
  description = "";
  caption = "";
  photo: Photo | null = null;
  ai: AiState = { kind: "idle" };
  /** What was added since the screen opened: «В ужин добавлено: 2 блюда, 873 ккал». */
  added: [string, number][] = [];
  portion: (PortionState & { meal: Meal }) | null = null;
  recipe: RecipeDraft | null = null;
  pickingIngredient = false;
  barcode: BarcodeState | null = null;
  reviewOpen = false;
  reviewDays = 1;
  review: ReviewState = { kind: "idle" };

  set<K extends keyof this>(k: K, v: this[K]) {
    this[k] = v;
    this.changed();
  }

  myFoods(): MyFoodRow[] {
    return [...getState().data.myFoods].sort((a, b) => b.lastUsed - a.lastUsed || a.name.localeCompare(b.name, "ru"));
  }

  mySpecs(): Map<string, FoodSpec> {
    return new Map(getState().data.myFoods.map((f) => [`my:${f.id}`, mySpec(f)]));
  }

  openAdd(meal?: Meal) {
    this.addingMeal = meal ?? (this.date === epochDay() ? mealByHour(new Date().getHours()) : "LUNCH");
    this.mode = "SEARCH";
    this.ai = { kind: "idle" };
    this.description = "";
    this.caption = "";
    this.photo = null;
    this.query = "";
    this.added = [];
    window.scrollTo({ top: 0 });
    this.changed();
  }

  closeAdd() {
    this.added = [];
    this.barcode = null;
    this.addingMeal = null;
    this.ai = { kind: "idle" };
    this.photo = null;
    this.query = "";
    this.portion = null;
    window.scrollTo({ top: 0 });
    this.changed();
  }

  /** «Назад»: closes the innermost thing first. */
  back() {
    if (this.portion) this.portion = null;
    else if (this.barcode) this.barcode = null;
    else if (this.ai.kind === "review") this.ai = { kind: "idle" };
    else if (this.pickingIngredient) { this.pickingIngredient = false; this.query = ""; }
    else if (this.mode !== "SEARCH") { this.mode = "SEARCH"; this.ai = { kind: "idle" }; }
    else if (this.query) this.query = "";
    else { this.closeAdd(); return; }
    this.changed();
  }

  /** Opened by «Голосом»: the text box explains the keyboard's microphone. */
  dictate = false;

  setMode(m: AddMode, dictate = false) {
    this.dictate = dictate;
    this.mode = m;
    this.ai = { kind: "idle" };
    window.scrollTo({ top: 0 });
    this.changed();
  }

  // ---------------------------------------------------------------- portion sheet

  pick(s: FoodSpec) {
    const q = this.query.trim();
    if (q) addFoodQuery(q);
    this.portion = { ...freshPortion(s), forRecipe: this.pickingIngredient, meal: this.addingMeal ?? "LUNCH" };
    this.changed();
  }

  pickRecent(p: PortionState) {
    this.portion = { ...p, forRecipe: this.pickingIngredient, meal: this.addingMeal ?? "LUNCH" };
    this.changed();
  }

  editEntry(e: FoodRow) {
    this.portion = { ...stateOf(e, this.library, this.mySpecs()), editing: e, meal: parseMeal(e.meal) };
    this.changed();
  }

  async confirmPortion(s: FoodSpec, unit: FoodUnit | null, amount: number, meal: Meal) {
    const p = this.portion;
    if (!p) return;
    this.portion = null;
    if (p.forRecipe) {
      const grams = gramsOf(unit, amount);
      if (this.recipe) {
        this.recipe = { ...this.recipe, ingredients: [...this.recipe.ingredients, { name: s.name, grams: round1(grams), kcal100: s.kcal100, p100: s.p100, f100: s.f100, c100: s.c100, ref: s.ref }] };
      }
      this.pickingIngredient = false;
      this.query = "";
      this.changed();
      return;
    }
    if (p.editing) {
      const e = p.editing;
      await updateFood({ ...entryFor(e.epochDay, meal, s, unit, amount, e.source, e.createdAt), id: e.id });
      this.changed();
      return;
    }
    await addFood([entryFor(this.date, meal, s, unit, amount, sourceOf(s))]);
    if (s.ref.startsWith("my:")) await touchMyFood(Number(s.ref.slice(3)));
    // Stay on the add screen for the next dish; the bottom bar counts what was added.
    this.added = [...this.added, [s.name, totals(s, gramsOf(unit, amount)).kcal]];
    this.query = "";
    this.changed();
  }

  async deleteEditing() {
    const e = this.portion?.editing;
    if (!e) return;
    this.portion = null;
    await deleteFood(e.id);
    this.changed();
  }

  private favoriteRow(s: FoodSpec): MyFoodRow | undefined {
    const my = getState().data.myFoods;
    if (s.ref.startsWith("my:")) return my.find((f) => `my:${f.id}` === s.ref);
    if (s.ref.startsWith("lib:")) return my.find((f) => f.libRef === s.ref && f.favorite);
    return my.find((f) => f.favorite && f.libRef == null && f.recipe == null && f.name === s.name);
  }

  isFavorite = (s: FoodSpec) => this.favoriteRow(s)?.favorite === true;

  async toggleFavorite(s: FoodSpec) {
    const row = this.favoriteRow(s);
    if (!row) await addFavorite(s);
    else if (row.recipe != null) await saveMyFood({ ...row, favorite: !row.favorite });
    else if (row.favorite) await deleteMyFood(row.id);
    else await saveMyFood({ ...row, favorite: true });
    this.changed();
  }

  // ---------------------------------------------------------------- recipes

  newRecipe() {
    this.recipe = { id: 0, name: "", ingredients: [], cookedGrams: "", portionGrams: "" };
    window.scrollTo({ top: 0 });
    this.changed();
  }

  editRecipe(f: MyFoodRow) {
    const r = readRecipe(f.recipe) ?? { ingredients: [], cookedGrams: null, portionGrams: null };
    this.recipe = { id: f.id, name: f.name, ingredients: r.ingredients, cookedGrams: r.cookedGrams != null ? fmtInput(r.cookedGrams) : "", portionGrams: r.portionGrams != null ? fmtInput(r.portionGrams) : "" };
    window.scrollTo({ top: 0 });
    this.changed();
  }

  async saveRecipe() {
    const d = this.recipe;
    if (!d) return;
    const data = recipeData(d);
    if (!d.name.trim() || !data.ingredients.length) return;
    const per = recipePer100(data);
    const old = getState().data.myFoods.find((f) => f.id === d.id);
    await saveMyFood({
      id: d.id, name: d.name.trim(), kcal100: per[0], p100: per[1], f100: per[2], c100: per[3], units: "", favorite: old?.favorite ?? false,
      recipe: writeRecipe(data), libRef: null, createdAt: old?.createdAt ?? 0, lastUsed: old?.lastUsed ?? 0, uses: old?.uses ?? 0,
    });
    this.recipe = null;
    this.listTab = "RECIPES";
    this.changed();
  }

  async deleteRecipe() {
    const id = this.recipe?.id;
    this.recipe = null;
    if (id) await deleteMyFood(id);
    this.changed();
  }

  // ---------------------------------------------------------------- AI

  private names = () => this.library?.items.map((i) => i.name) ?? [];

  estimateText() {
    const text = this.description.trim();
    if (!text) return;
    this.runAi("AI_TEXT", `Описание пользователя: ${text}`, () => foodAi.fromText(aiSettings(), this.names(), text));
  }

  async setPhoto(file: File) {
    try {
      this.photo = await loadPhoto(file);
      this.ai = { kind: "idle" };
    } catch {
      this.ai = { kind: "error", message: "Не удалось открыть фото. Попробуйте другое." };
    }
    this.changed();
  }

  estimatePhoto() {
    const ph = this.photo;
    if (!ph) return;
    const cap = this.caption.trim();
    this.runAi("AI_PHOTO", "Фото еды" + (cap ? ` (уточнение пользователя: ${cap})` : ""), () => foodAi.fromPhoto(aiSettings(), this.names(), ph.base64, cap));
  }

  private async runAi(source: string, origin: string, block: () => Promise<foodAi.FoodEstimate>) {
    this.ai = { kind: "running" };
    this.changed();
    try {
      const est = await block();
      if (!est.isFood || !est.items.length) {
        this.ai = { kind: "error", message: est.comment.trim() || "ИИ не нашёл здесь еды." };
      } else {
        const d = matchLibrary(est.items, this.library);
        // For photos the first recognition becomes the «description» the chat works from.
        const o = source === "AI_PHOTO" ? `${origin}. Распознано по фото: ${d.map((x) => `${x.item.name} ${fmt1(x.item.grams)} г`).join(", ")}. ${est.comment}` : origin;
        this.ai = { kind: "review", items: d, comment: est.comment, source, origin: o, chat: [], refining: false };
      }
    } catch (e) {
      this.ai = { kind: "error", message: humanError(e) };
    }
    this.changed();
  }

  /** «Каши было 150 г, и без сахара» → the AI returns the whole corrected list. */
  async sendCorrection(message: string) {
    const r = this.ai;
    const text = message.trim();
    if (r.kind !== "review" || !text || r.refining) return;
    const before = r.items;
    const history = r.chat.filter((c) => c.fromUser).map((c) => c.text);
    this.ai = { ...r, chat: [...r.chat, { fromUser: true, text }], refining: true };
    this.changed();
    try {
      const est = await foodAi.refine(aiSettings(), this.names(), r.origin, before.map((d) => d.item), history, text);
      const now = this.ai;
      if (now.kind !== "review") return;
      if (!est.items.length) {
        this.ai = { ...now, chat: [...now.chat, { fromUser: false, text: est.comment.trim() || "Не понял, что поменять. Опишите иначе." }], refining: false };
      } else {
        const d = matchLibrary(est.items, this.library);
        const diff = describeChanges(before.map((x) => x.item), d.map((x) => x.item));
        this.ai = { ...now, items: d, comment: est.comment, chat: [...now.chat, { fromUser: false, text: [est.comment, diff].filter((x) => x.trim()).join("\n") }], refining: false };
      }
    } catch (e) {
      const now = this.ai;
      if (now.kind === "review") this.ai = { ...now, chat: [...now.chat, { fromUser: false, text: humanError(e) }], refining: false };
    }
    this.changed();
  }

  updateDraft(i: number, f: (d: DraftItem) => DraftItem) {
    const r = this.ai;
    if (r.kind !== "review") return;
    this.ai = { ...r, items: r.items.map((d, j) => (j === i ? f(d) : d)) };
    this.changed();
  }

  backToInput() {
    this.ai = { kind: "idle" };
    this.changed();
  }

  /** Saves the reviewed items; optionally also stores them as one favourite dish (per 100 g). */
  async saveReview(favoriteName: string | null) {
    const r = this.ai;
    const meal = this.addingMeal;
    if (r.kind !== "review" || !meal) return;
    const selected = r.items.filter((d) => d.selected);
    const items = selected.map((d) => d.item);
    if (!items.length) return;
    const lib = this.library;
    const now = Date.now();
    // Library matches keep their reference (units, «recent»); the rest are stored per portion.
    const fromLib = selected.filter((d) => d.libRef && lib?.byRef(d.libRef) && d.item.grams > 0);
    const rest = selected.filter((d) => !fromLib.includes(d));
    await addFood([
      ...fromLib.map((d, i) => entryFor(this.date, meal, lib!.byRef(d.libRef!)!, null, d.item.grams, r.source, now + i)),
      ...rest.map((d, i) => entryOfItem(this.date, meal, d.item, r.source, now + fromLib.length + i)),
    ]);
    if (favoriteName?.trim()) {
      const fav = items.length === 1 ? { ...items[0], name: favoriteName.trim() } : combine(favoriteName.trim(), items);
      await addFavorite(specOfItem(fav));
    }
    this.afterAdding(items.map((i) => [i.name, i.kcal]));
  }

  /** Manual entry: values for the portion; optionally saved as an own product (per 100 g). */
  async saveManual(item: FoodItem, toFavorites: boolean) {
    const meal = this.addingMeal;
    if (!meal) return;
    await addFood([entryOfItem(this.date, meal, item, "MANUAL", Date.now())]);
    if (toFavorites) await addFavorite(specOfItem(item));
    this.afterAdding([[item.name, item.kcal]]);
  }

  private afterAdding(items: [string, number][]) {
    this.added = [...this.added, ...items];
    this.ai = { kind: "idle" };
    this.mode = "SEARCH";
    this.description = "";
    this.caption = "";
    this.photo = null;
    this.query = "";
    window.scrollTo({ top: 0 });
    this.changed();
  }

  // ---------------------------------------------------------------- barcode

  openScanner() {
    this.barcode = { kind: "scan" };
    this.changed();
  }

  scanFailed(message: string) {
    this.barcode = { kind: "manual", error: message };
    this.changed();
  }

  /** Scanned (or typed) code: own cache → Open Food Facts → «not found» (offer a label photo). */
  async onBarcode(code: string) {
    const clean = code.replace(/\D/g, "");
    if (clean.length < 6) {
      this.barcode = { kind: "manual", error: "Код слишком короткий — проверьте цифры под штрихкодом." };
      this.changed();
      return;
    }
    this.barcode = { kind: "loading", code: clean };
    this.changed();
    const cached = getState().data.myFoods.find((f) => f.libRef === `off:${clean}`);
    if (cached) {
      this.barcode = null;
      this.pick(mySpec(cached));
      return;
    }
    let product;
    try {
      product = await lookupBarcode(clean);
    } catch (e) {
      this.barcode = { kind: "notFound", code: clean, offline: e instanceof OfflineError };
      this.changed();
      return;
    }
    if (!product) {
      this.barcode = { kind: "notFound", code: clean, offline: false };
      this.changed();
      return;
    }
    const id = await saveMyFood({
      id: 0, name: product.name, kcal100: product.kcal100, p100: product.p100, f100: product.f100, c100: product.c100,
      units: encodeUnits(product.units, product.liquid), favorite: false, recipe: null, libRef: `off:${clean}`, createdAt: 0, lastUsed: 0, uses: 0,
    });
    this.barcode = null;
    const row = getState().data.myFoods.find((f) => f.id === id);
    this.pick(row ? mySpec(row) : { ref: `my:${id}`, name: product.name, category: "Моё", kcal100: product.kcal100, p100: product.p100, f100: product.f100, c100: product.c100, units: product.units, liquid: product.liquid, aliases: [] });
  }

  private codeOfBarcode(): string {
    const b = this.barcode;
    return b && (b.kind === "notFound" || b.kind === "label" || b.kind === "loading") ? b.code : "";
  }

  typeLabel() {
    this.barcode = { kind: "label", code: this.codeOfBarcode(), reading: null, running: false, error: null };
    this.changed();
  }

  /** Photo of the nutrition table → AI reads per-100 values. */
  async readLabel(file: File) {
    const code = this.codeOfBarcode();
    this.barcode = { kind: "label", code, reading: null, running: true, error: null };
    this.changed();
    try {
      const ph = await loadPhoto(file);
      const r = await foodAi.readLabel(aiSettings(), ph.base64);
      this.barcode = r.isLabel
        ? { kind: "label", code, reading: r, running: false, error: null }
        : { kind: "label", code, reading: null, running: false, error: r.comment.trim() || "Не удалось прочитать таблицу. Снимите ближе и ровнее." };
    } catch (e) {
      this.barcode = { kind: "label", code, reading: null, running: false, error: humanError(e) };
    }
    this.changed();
  }

  /** Saves a product read from a label (or typed by hand) and opens its portion sheet. */
  async saveLabelProduct(code: string, name: string, kcal: number, p: number, f: number, c: number, serving: number | null, pack: number | null, liquid: boolean) {
    const units: FoodUnit[] = [];
    if (serving && serving > 0) units.push({ name: "порция", grams: serving });
    if (pack && pack > 0) units.push({ name: "упаковка", grams: pack });
    const title = name.trim() || "Продукт";
    const id = await saveMyFood({
      id: 0, name: title, kcal100: kcal, p100: p, f100: f, c100: c, units: encodeUnits(units, liquid), favorite: true, recipe: null,
      libRef: code ? `off:${code}` : null, createdAt: 0, lastUsed: 0, uses: 0,
    });
    this.barcode = null;
    this.pick({ ref: `my:${id}`, name: title, category: "Моё", kcal100: kcal, p100: p, f100: f, c100: c, units, liquid, aliases: [] });
  }

  // ---------------------------------------------------------------- nutrition review

  async runReview() {
    const days = this.reviewDays;
    this.review = { kind: "running" };
    this.changed();
    try {
      this.review = { kind: "done", review: await foodAi.reviewDiet(aiSettings(), reviewContext(days)), days };
    } catch (e) {
      this.review = { kind: "error", message: humanError(e) };
    }
    this.changed();
  }

  // ---------------------------------------------------------------- water
  addGlass = () => addGlass(this.date);
  removeGlass = () => removeLastGlass(this.date);
}

/** Stores a food as a favourite «per 100 g» product (keeps its units). */
export function addFavorite(s: FoodSpec) {
  return saveMyFood({
    id: 0, name: s.name, kcal100: s.kcal100, p100: s.p100, f100: s.f100, c100: s.c100, units: encodeUnits(s.units, s.liquid), favorite: true,
    recipe: null, libRef: s.ref.startsWith("lib:") ? s.ref : null, createdAt: 0, lastUsed: 0, uses: 0,
  });
}

const dm = (day: number) => shortDate(dateOf(day)).replace(/^(\d+) (\S{3})\S*$/, "$1 $2");

/** Everything the AI needs for the review, as compact text: profile, norms, days, meals, workouts. */
export function reviewContext(days: number, now = new Date()): string {
  const s = getState();
  const today = epochDay(now);
  const from = today - (days - 1);
  const p = profileOf(s);
  const a = analysisOf(s) ?? (p ? baseAnalysis(p) : null);
  const food = s.data.food.filter((f) => f.epochDay >= from).sort((x, y) => x.epochDay - y.epochDay || x.createdAt - y.createdAt);
  const water = new Map<number, number>();
  for (const w of s.data.water) if (w.epochDay >= from) water.set(w.epochDay, (water.get(w.epochDay) ?? 0) + w.ml);
  const logs = s.data.workoutLogs.filter((l) => l.epochDay >= from);
  const r0 = (v: number) => Math.round(v);
  const L: string[] = [];
  L.push(`Сейчас: ${dm(today)}, ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}.`);
  if (p) {
    L.push(`Профиль: ${labelOf(SEX, p.sex).toLowerCase()}, ${p.age} лет, ${p.heightCm} см, ${fmt1(p.weightKg)} кг; цель — ${labelOf(GOALS, p.goal).toLowerCase()}` +
      (p.targetWeightKg != null ? ` до ${fmt1(p.targetWeightKg)} кг` : "") + `; питание: ${labelOf(DIET_TYPE, p.dietType).toLowerCase()}, ${p.mealsPerDay} приёма в день.`);
    if (stateLabel(p)) L.push(`Особое состояние: ${stateLabel(p)}. Дефицит калорий и диеты не предлагай; напомни о продуктах, которых сейчас лучше избегать, если они есть в записях.`);
    if (p.allergies.trim()) L.push(`Аллергии: ${p.allergies}.`);
    if (p.dislikedFoods.trim()) L.push(`Не ест: ${p.dislikedFoods}.`);
  }
  if (a) L.push(`Норма в день: ${a.dailyCalories} ккал, белки ${a.proteinG} г, жиры ${a.fatG} г, углеводы ${a.carbsG} г, вода ${a.waterMl} мл.`);
  L.push(`Период: ${days === 1 ? "сегодня" : `последние ${days} дн. (${dm(from)} — ${dm(today)})`}.`);
  L.push("По дням:");
  for (let d = from; d <= today; d++) {
    const list = food.filter((f) => f.epochDay === d);
    const t = list.reduce((acc, e) => ({ k: acc.k + e.kcal, p: acc.p + e.protein, f: acc.f + e.fat, c: acc.c + e.carbs }), { k: 0, p: 0, f: 0, c: 0 });
    const w = water.get(d);
    const wk = logs.filter((l) => l.epochDay === d);
    L.push(`- ${dm(d)}: ` + (list.length ? `${t.k} ккал, Б ${r0(t.p)} Ж ${r0(t.f)} У ${r0(t.c)}` : "записей нет") +
      (w != null ? `, вода ${w} мл` : "") + (wk.length ? ", тренировка: " + wk.map((l) => `${l.title} ≈${l.kcal} ккал`).join(", ") : ""));
  }
  if (days <= 3) {
    L.push("Что ел:");
    const byDay = new Map<number, FoodRow[]>();
    for (const f of food) byDay.set(f.epochDay, [...(byDay.get(f.epochDay) ?? []), f]);
    for (const [d, list] of byDay) {
      L.push(`${dm(d)}:`);
      const byMeal = new Map<Meal, FoodRow[]>();
      for (const f of list) byMeal.set(parseMeal(f.meal), [...(byMeal.get(parseMeal(f.meal)) ?? []), f]);
      for (const [meal, l] of byMeal) {
        L.push(`  ${MEAL_LABEL[meal]}: ` + l.map((e) => `${e.name} ${e.grams != null ? `${fmt1(e.grams)} г ` : ""}(${e.kcal} ккал, Б ${fmt1(e.protein)})`).join(", "));
      }
    }
  } else {
    const counts = new Map<string, number>();
    for (const f of food) counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
    L.push("Чаще всего ест: " + [...counts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([n, c]) => `${n} ×${c}`).join(", "));
  }
  if (a && days <= 7) {
    const todayList = food.filter((f) => f.epochDay === today);
    const k = todayList.reduce((x, e) => x + e.kcal, 0);
    const pr = todayList.reduce((x, e) => x + e.protein, 0);
    L.push(`Осталось на сегодня: ${a.dailyCalories - k} ккал, белка ${r0(a.proteinG - pr)} г.`);
  }
  return L.join("\n");
}
