// Built-in exercise list with Everkinetic line drawings (data/catalog/ExerciseCatalog.kt, ai/ExerciseMatcher.kt
// ExerciseLinker, ui/exercise/ExerciseVisuals.kt muscleOf / photoEntry, SessionScreen needsWeight, PlanCards workoutMuscles).
import { useEffect, useState } from "preact/hooks";
import type { PlanExercise, PlanPhase, WorkoutPlan } from "../model";
import { WOMEN } from "./women";

export type Muscle = "CHEST" | "BACK" | "LEGS" | "SHOULDERS" | "ARMS" | "ABS" | "CARDIO" | "STRETCH" | "FULLBODY";
export const MUSCLES: Muscle[] = ["CHEST", "BACK", "LEGS", "SHOULDERS", "ARMS", "ABS", "CARDIO", "STRETCH", "FULLBODY"];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  CHEST: "Грудь", BACK: "Спина", LEGS: "Ноги и ягодицы", SHOULDERS: "Плечи", ARMS: "Руки", ABS: "Пресс",
  CARDIO: "Кардио", STRETCH: "Растяжка", FULLBODY: "Всё тело",
};
/** Short name for tiles and charts («Ноги» instead of «Ноги и ягодицы»). */
export const muscleShort = (m: Muscle) => (m === "LEGS" ? "Ноги" : MUSCLE_LABEL[m]);
export const MUSCLE_COLOR: Record<Muscle, string> = {
  CHEST: "var(--kcal)", BACK: "var(--water)", LEGS: "var(--protein)", SHOULDERS: "var(--fat)", ARMS: "var(--heart)",
  ABS: "var(--carbs)", CARDIO: "var(--danger)", STRETCH: "var(--steps)", FULLBODY: "var(--accent)",
};
export const parseMuscle = (s: string | null | undefined): Muscle | null => (MUSCLES.includes(s as Muscle) ? (s as Muscle) : null);
/** Which side of the figure shows a group better. */
export const onBack = (m: Muscle) => m === "BACK";

export interface CatalogExercise { id: number; en: string; ru?: string; group: string; equipment?: string[]; images?: string[] }
export const displayName = (e: CatalogExercise) => e.ru || e.en;
export const catalogMuscle = (e: CatalogExercise): Muscle => parseMuscle(e.group) ?? "FULLBODY";
/** Where a drawing is served from (public/exercises). */
export const imageUrl = (file: string) => `./exercises/${file}`;

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").replace(/[«»"'.,:;!?()\-–—]/g, " ").replace(/\s+/g, " ").trim();
}

/** Keyword guess of the muscle group for exercises not in the catalog. */
export function guessMuscle(name: string): Muscle {
  const n = normalize(name);
  const has = (...w: string[]) => w.some((x) => n.includes(x));
  if (has("растяж", "поза ", "мфр", "массаж", "ролл")) return "STRETCH";
  if (has("бег", "кардио", "велотрен", "дорожк", "скакалк", "прыж", "берпи", "эллипс", "ходьб", "джампинг")) return "CARDIO";
  if (has("пресс", "скруч", "планк", "вакуум", "подъем ног", "подъем колен", "велосипед лежа")) return "ABS";
  if (has("жим ног", "присед", "выпад", "ягодич", "икр", "носки", "бедр", "ног", "румынск", "зашагив", "болгарск")) return "LEGS";
  if (has("бицепс", "трицепс", "сгибан", "францу", "молотк", "разгибание рук", "предплеч", "обратные отжимания")) return "ARMS";
  if (has("плеч", "мах", "армейск", "шраг", "дельт", "над головой", "к подбородку", "y подъем")) return "SHOULDERS";
  if (has("тяга", "подтяг", "гиперэкст", "становая", "спин", "пуловер")) return "BACK";
  if (has("жим", "отжиман", "развед", "груд", "бабочк", "кроссовер", "брусь")) return "CHEST";
  return "FULLBODY";
}

const EQUIPMENT_SHORT: Record<string, string> = {
  DUMBBELLS: "dumbbell", BARBELL: "barbell", KETTLEBELL: "kettlebell", BANDS: "band", FITBALL: "ball", GYM: "gym", OTHER: "other",
};

export class Catalog {
  private ids = new Map<number, CatalogExercise>();
  private names = new Map<string, CatalogExercise>();
  constructor(readonly items: CatalogExercise[]) {
    for (const e of items) {
      this.ids.set(e.id, e);
      if (e.en) this.names.set(normalize(e.en), e);
      if (e.ru) this.names.set(normalize(e.ru), e);
    }
  }
  byId(id: number | undefined): CatalogExercise | null { return id && id > 0 ? this.ids.get(id) ?? null : null; }
  /** Exact match after normalisation (case, «ё», punctuation), by English or Russian name. */
  byName(name: string): CatalogExercise | null { return this.names.get(normalize(name)) ?? null; }
  /** Compact list for AI prompts: "id: name (equipment)". */
  promptList(keep: (e: CatalogExercise) => boolean = (e) => e.id <= 1000): string {
    return this.items.filter(keep).map((e) => `${e.id}: ${displayName(e)} (${(e.equipment?.[0] && EQUIPMENT_SHORT[e.equipment[0]]) || "body"})`).join("\n");
  }
}

export const EMPTY_CATALOG = new Catalog([]);
let loaded: Catalog | null = null;
let loading: Promise<Catalog> | null = null;

/** The list is a separate file, fetched the first time the workouts need it. */
export function loadCatalog(): Promise<Catalog> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import("./catalog.json?raw").then((m) => (loaded = new Catalog([...(JSON.parse(m.default) as CatalogExercise[]), ...WOMEN]))).catch((e) => { loading = null; throw e; });
  return loading;
}

/** The catalog, or an empty one until it arrives (then the screen redraws). */
export function useCatalog(): Catalog {
  const [c, setC] = useState<Catalog>(loaded ?? EMPTY_CATALOG);
  useEffect(() => {
    if (!loaded) loadCatalog().then(setC).catch(() => {});
  }, []);
  return c;
}

// ---------------------------------------------------------------- plan exercises and the catalog

/** Ties a plan exercise to the catalog and fills in the muscle group (ExerciseLinker.link). */
export function link(e: PlanExercise, cat: Catalog): PlanExercise {
  const entry = cat.byId(e.catalogId) ?? cat.byName(e.name);
  const muscle = parseMuscle(e.muscle) ?? (entry ? catalogMuscle(entry) : null) ?? guessMuscle(e.name);
  return { ...e, catalogId: entry?.id ?? 0, muscle };
}

export const linkPhase = (p: PlanPhase, cat: Catalog): PlanPhase => ({
  ...p, workouts: p.workouts.map((w) => ({ ...w, exercises: w.exercises.map((e) => link(e, cat)) })),
});
export const linkPlan = (plan: WorkoutPlan, cat: Catalog): WorkoutPlan => ({ ...plan, phases: plan.phases.map((p) => linkPhase(p, cat)) });

/** Catalog entry with drawings for a plan exercise, or null. */
export function photoEntry(e: PlanExercise, cat: Catalog): CatalogExercise | null {
  const entry = cat.byId(e.catalogId) ?? cat.byName(e.name);
  return entry?.images?.length ? entry : null;
}

/** Main muscle of a plan exercise: from the plan, the catalog, or guessed from the name. */
export function muscleOf(e: PlanExercise, cat: Catalog): Muscle {
  const entry = cat.byId(e.catalogId) ?? cat.byName(e.name);
  return parseMuscle(e.muscle) ?? (entry ? catalogMuscle(entry) : null) ?? guessMuscle(e.name);
}

/** Weights make sense with dumbbells, a barbell, a kettlebell or a machine, or when the plan gives one. */
export function needsWeight(e: PlanExercise, cat: Catalog): boolean {
  if (e.weightKg > 0) return true;
  const eq = (cat.byId(e.catalogId) ?? cat.byName(e.name))?.equipment ?? [];
  if (eq.some((x) => x === "DUMBBELLS" || x === "BARBELL" || x === "KETTLEBELL" || x === "GYM")) return true;
  const n = normalize(e.name);
  return ["гантел", "штанг", "гир", "тренаж", "блок", "кроссовер", "смит"].some((w) => n.includes(w));
}

/** Muscle groups a workout trains, most exercises first (without cardio and stretching). */
export function workoutMuscles(exercises: PlanExercise[], cat: Catalog): Muscle[] {
  const count = new Map<Muscle, number>();
  for (const e of exercises) {
    const m = muscleOf(e, cat);
    for (const x of m === "FULLBODY" ? (["CHEST", "BACK", "LEGS"] as Muscle[]) : [m]) {
      if (x !== "CARDIO" && x !== "STRETCH") count.set(x, (count.get(x) ?? 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
}

/** Phase colour by effort: easy — blue, start — green, load — orange, peak — red. */
export function phaseColor(p: PlanPhase): string {
  const nums = (p.effort ?? "").match(/\d+/g)?.map(Number) ?? [];
  if (!nums.length) return "var(--accent)";
  const top = Math.max(...nums);
  return top <= 5 ? "var(--water)" : top <= 6 ? "var(--success)" : top <= 8 ? "var(--fat)" : "var(--danger)";
}
