// Backup file shared with the Android app (data/BackupManager.kt): the same JSON, format 1.
// A file made on Android opens here and the other way round. API keys are never included.

import { TABLES, type TableName, type Tables } from "./db";
import type { FoodRow, MyFoodRow } from "./model";

export interface BackupData {
  format: number;
  exportedAt: number;
  appVersion: string;
  profiles: Tables["profiles"][];
  plans: Tables["plans"][];
  workoutLogs: Tables["workoutLogs"][];
  food: Tables["food"][];
  favorites?: LegacyFavorite[];
  myFoods: Tables["myFoods"][];
  water: Tables["water"][];
  weights: Tables["weights"][];
  reviews: Tables["reviews"][];
  healthDays: Tables["healthDays"][];
  achievements: Tables["achievements"][];
  advisorFavorites: Tables["advisorFavorites"][];
  prefs: Record<string, string>;
}

/** Favourites of versions ≤ 1.5: converted into my foods on import. */
interface LegacyFavorite { id?: number; name: string; grams: number | null; kcal: number; protein: number; fat: number; carbs: number; uses?: number; lastUsed?: number }

export const WEB_VERSION = "web 0.1";

export function makeBackup(data: { [T in TableName]: Tables[T][] }, prefs: Record<string, string>, now = Date.now()): string {
  const b: BackupData = {
    format: 1,
    exportedAt: now,
    appVersion: "1.11",
    profiles: data.profiles, plans: data.plans, workoutLogs: data.workoutLogs, food: data.food,
    favorites: [], myFoods: data.myFoods, water: data.water, weights: data.weights, reviews: data.reviews,
    healthDays: data.healthDays, achievements: data.achievements, advisorFavorites: data.advisorFavorites,
    prefs,
  };
  return JSON.stringify(b);
}

export class BackupError extends Error {}

/** Checks and normalises a backup the same way BackupManager.importJson does. */
export function readBackup(text: string): { data: { [T in TableName]: Tables[T][] }; prefs: Record<string, string>; summary: string } {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError("это не файл резервной копии ФитМентора");
  }
  if (!raw || typeof raw !== "object" || typeof raw.exportedAt !== "number") throw new BackupError("это не файл резервной копии ФитМентора");
  if ((raw.format ?? 1) !== 1) throw new BackupError("неизвестный формат файла");
  if (!Array.isArray(raw.profiles) || raw.profiles.length === 0) throw new BackupError("в файле нет анкеты");

  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const data = {} as { [T in TableName]: Tables[T][] };
  for (const t of TABLES) (data as any)[t] = list((raw as any)[t]);
  data.food = data.food.map(withPer100);
  if (data.myFoods.length === 0) data.myFoods = list<LegacyFavorite>(raw.favorites).map((f, i) => favoriteToMyFood(f, i + 1));
  const prefs: Record<string, string> = {};
  if (raw.prefs && typeof raw.prefs === "object") for (const [k, v] of Object.entries(raw.prefs)) if (typeof v === "string") prefs[k] = v;
  return {
    data,
    prefs,
    summary: `тренировок ${data.workoutLogs.length}, записей еды ${data.food.length}, взвешиваний ${data.weights.length}`,
  };
}

export function favoriteToMyFood(f: LegacyFavorite, id: number): MyFoodRow {
  const g = f.grams != null && f.grams > 0 ? f.grams : null;
  const k = g != null ? 100 / g : 1;
  return {
    id: f.id ?? id, name: f.name,
    kcal100: f.kcal * k, p100: f.protein * k, f100: f.fat * k, c100: f.carbs * k,
    units: `порция=${g ?? 100.0}`, favorite: true, recipe: null, libRef: null,
    createdAt: f.lastUsed ?? 0, lastUsed: f.lastUsed ?? 0, uses: f.uses ?? 0,
  };
}

export function withPer100(e: FoodRow): FoodRow {
  const g = e.grams != null && e.grams > 0 ? e.grams : null;
  if (g == null || e.kcal100 != null) return e;
  const k = 100 / g;
  return { ...e, kcal100: e.kcal * k, p100: e.protein * k, f100: e.fat * k, c100: e.carbs * k, amount: e.amount ?? g };
}

/** File name like the Android one: fitmentor_2026-12-21_09-30.json */
export function backupFileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `fitmentor_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}.json`;
}
