// The whole app state in memory (the data is small), mirrored to IndexedDB on every change.
import { useLayoutEffect, useState } from "preact/hooks";
import { makeBackup, readBackup } from "./backup";
import { minCalories } from "./calc/nutrition";
import { formula } from "./calc/paces";
import { extra, formulaWeight, stateLabel } from "./calc/women";
import { epochDay } from "./dates";
import * as db from "./db";
import type { TableName, Tables } from "./db";
import {
  DEFAULT_PROFILE, GLASS_ML, type AchievementRow, type AdvisorFavoriteRow, type FoodRow, type HealthDayRow, type MyFoodRow, type Profile, type ProfileAnalysis, type ReviewRow, type WorkoutLogRow, type WorkoutPlan,
} from "./model";

export type Data = { [T in TableName]: Tables[T][] };

export interface Appearance { theme: "AUTO" | "LIGHT" | "DARK"; accent: string; textSize: string; simpleGraphics: boolean }
const DEFAULT_APPEARANCE: Appearance = { theme: "AUTO", accent: "GREEN", textSize: "NORMAL", simpleGraphics: false };

export interface State {
  ready: boolean;
  data: Data;
  /** Android-compatible settings (go into the backup). */
  prefs: Record<string, string>;
  /** Device-only values: when the last backup was made, when to remind again. */
  lastBackupAt: number;
  backupSnoozeUntil: number;
}

const empty = (): Data => ({
  profiles: [], plans: [], workoutLogs: [], food: [], myFoods: [], water: [], weights: [], reviews: [],
  healthDays: [], achievements: [], advisorFavorites: [],
});

let state: State = { ready: false, data: empty(), prefs: {}, lastBackupAt: 0, backupSnoozeUntil: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function useAppState(): State {
  const [, tick] = useState(0);
  const seen = state;
  // Layout effect: subscribes right after rendering (a plain effect may wait for the next frame,
  // and a change made meanwhile would be missed), then catches up if the state already moved on.
  useLayoutEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    if (state !== seen) l();
    return () => void listeners.delete(l);
  }, []);
  return state;
}

export const getState = () => state;

export async function load(): Promise<void> {
  const data = empty();
  for (const t of db.TABLES) (data as any)[t] = await db.all(t);
  set({
    ready: true,
    data,
    prefs: (await db.getKv<Record<string, string>>("prefs")) ?? {},
    lastBackupAt: (await db.getKv<number>("lastBackupAt")) ?? 0,
    backupSnoozeUntil: (await db.getKv<number>("backupSnoozeUntil")) ?? 0,
  });
}

// ---------------------------------------------------------------- reading

export function profileOf(s: State): Profile | null {
  const row = s.data.profiles.find((r) => r.id === 1) ?? s.data.profiles[0];
  if (!row) return null;
  try {
    return { ...DEFAULT_PROFILE, ...JSON.parse(row.json) } as Profile;
  } catch {
    return null;
  }
}

export function analysisOf(s: State): ProfileAnalysis | null {
  const row = s.data.profiles.find((r) => r.id === 1) ?? s.data.profiles[0];
  if (!row?.analysisJson) return null;
  try {
    return JSON.parse(row.analysisJson) as ProfileAnalysis;
  } catch {
    return null;
  }
}

export function planOf(s: State): WorkoutPlan | null {
  const row = s.data.plans[0];
  if (!row) return null;
  try {
    return JSON.parse(row.json) as WorkoutPlan;
  } catch {
    return null;
  }
}

export function appearanceOf(s: State): Appearance {
  try {
    return { ...DEFAULT_APPEARANCE, ...(s.prefs.appearance ? JSON.parse(s.prefs.appearance) : {}) };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Latest weighing, else the questionnaire weight. */
export function currentWeight(s: State, p: Profile): number {
  let best: { epochDay: number; createdAt: number; kg: number } | null = null;
  for (const w of s.data.weights) {
    if (!best || w.epochDay > best.epochDay || (w.epochDay === best.epochDay && w.createdAt > best.createdAt)) best = w;
  }
  return best?.kg ?? p.weightKg;
}

export const waterFor = (s: State, day: number) => s.data.water.filter((w) => w.epochDay === day).reduce((a, w) => a + w.ml, 0);

export function eatenFor(s: State, day: number) {
  const t = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  for (const f of s.data.food) {
    if (f.epochDay !== day) continue;
    t.kcal += f.kcal; t.protein += f.protein; t.fat += f.fat; t.carbs += f.carbs;
  }
  return t;
}

export const hasData = (s: State) => s.data.profiles.length > 0;

// ---------------------------------------------------------------- writing

async function putRow<T extends TableName>(t: T, row: Tables[T]) {
  await db.put(t, row);
  const key = t === "healthDays" ? "epochDay" : "id";
  const list = (state.data[t] as any[]).filter((r) => r[key] !== (row as any)[key]);
  set({ data: { ...state.data, [t]: [...list, row] } });
}

export async function addGlass(day = epochDay()) {
  await putRow("water", { id: db.nextId(state.data.water), epochDay: day, createdAt: Date.now(), ml: GLASS_ML });
}

/** Removes the last glass of the day (as NutritionRepository.removeLastGlass). */
export async function removeLastGlass(day = epochDay()) {
  const last = state.data.water.filter((w) => w.epochDay === day).sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)[0];
  if (!last) return;
  await db.remove("water", last.id);
  set({ data: { ...state.data, water: state.data.water.filter((w) => w.id !== last.id) } });
}

// ---------------------------------------------------------------- food diary and own foods

/** Adds diary entries (ids as Room would give them). Returns the saved rows. */
export async function addFood(rows: Omit<FoodRow, "id">[]): Promise<FoodRow[]> {
  if (!rows.length) return [];
  let id = db.nextId(state.data.food);
  const saved = rows.map((r) => ({ ...r, id: id++ }) as FoodRow);
  await db.putMany("food", saved);
  set({ data: { ...state.data, food: [...state.data.food, ...saved] } });
  return saved;
}

export const updateFood = (row: FoodRow) => putRow("food", row);

export async function deleteFood(id: number) {
  await db.remove("food", id);
  set({ data: { ...state.data, food: state.data.food.filter((f) => f.id !== id) } });
}

/** Own product / favourite / recipe: id 0 = new. Returns its id. */
export async function saveMyFood(f: MyFoodRow): Promise<number> {
  if (f.id === 0) {
    const now = Date.now();
    const row = { ...f, id: db.nextId(state.data.myFoods), createdAt: now, lastUsed: now };
    await putRow("myFoods", row);
    return row.id;
  }
  await putRow("myFoods", f);
  return f.id;
}

export async function deleteMyFood(id: number) {
  await db.remove("myFoods", id);
  set({ data: { ...state.data, myFoods: state.data.myFoods.filter((f) => f.id !== id) } });
}

/** «Used now»: lastUsed and the use counter (NutritionDao.touchMyFood). */
export async function touchMyFood(id: number) {
  const f = state.data.myFoods.find((m) => m.id === id);
  if (f) await putRow("myFoods", { ...f, lastUsed: Date.now(), uses: f.uses + 1 });
}

/** «Вы искали»: the last 8 searches, newest first (the Android pref food_queries). */
export const foodQueries = (s: State) => (s.prefs.food_queries ?? "").split("\n").filter((q) => q.trim());

export async function addFoodQuery(q: string) {
  const old = foodQueries(state).filter((x) => x.toLowerCase() !== q.toLowerCase());
  await setPref("food_queries", [q, ...old].slice(0, 8).join("\n"));
}

export const clearFoodQueries = () => setPref("food_queries", undefined);

/** Saves the questionnaire (and the norms when given) into the single profile row, id 1, as Android does. */
export async function saveProfile(p: Profile, analysis?: ProfileAnalysis | null) {
  const old = state.data.profiles.find((r) => r.id === 1) ?? state.data.profiles[0];
  const analysisJson = analysis === undefined ? old?.analysisJson ?? null : analysis ? JSON.stringify(analysis) : null;
  await putRow("profiles", { id: 1, json: JSON.stringify({ ...p, updatedAt: Date.now() }), analysisJson });
}

export async function saveAnalysis(a: ProfileAnalysis) {
  const p = profileOf(state);
  if (p) await saveProfile(p, a);
}

/** Saves answers that don't affect the norms: keeps updatedAt, so no «анкета изменилась» prompts (ProfileRepository.saveQuiet). */
export async function saveProfileQuiet(p: Profile) {
  const old = state.data.profiles.find((r) => r.id === 1) ?? state.data.profiles[0];
  const oldP = profileOf(state);
  await putRow("profiles", { id: old?.id ?? 1, json: JSON.stringify({ ...p, updatedAt: oldP?.updatedAt ?? p.updatedAt }), analysisJson: old?.analysisJson ?? null });
}

/** New norms after a weigh-in: the questionnaire itself didn't change, so updatedAt stays. */
export async function saveAnalysisQuiet(a: ProfileAnalysis) {
  const old = state.data.profiles.find((r) => r.id === 1) ?? state.data.profiles[0];
  if (old) await putRow("profiles", { ...old, analysisJson: JSON.stringify(a) });
}

/**
 * A new trimester or a baby half a year old changes the extra food: moves the saved norms (also those from the AI) by
 * the difference. Returns what to tell the user, or null when nothing changed.
 */
export async function refreshWomanNorms(): Promise<string | null> {
  const p = profileOf(state);
  const a = analysisOf(state);
  if (!p || !a || a.manual) return null;
  const e = extra(p);
  const dKcal = e.kcal - (Number(a.womanKcal) || 0), dWater = e.waterMl - (Number(a.womanWater) || 0);
  if (dKcal === 0 && dWater === 0) return null;
  const dailyCalories = Math.max(minCalories(p), a.dailyCalories + dKcal);
  const proteinG = e.kcal > 0 ? Math.max(a.proteinG, Math.round(formulaWeight(p) + e.proteinG)) : a.proteinG;
  await saveAnalysisQuiet({
    ...a, dailyCalories, proteinG, carbsG: Math.max(0, Math.round((dailyCalories - proteinG * 4 - a.fatG * 9) / 4)), waterMl: a.waterMl + dWater,
    womanKcal: e.kcal, womanWater: e.waterMl, paces: formula(p),
  });
  return `${stateLabel(p) || "Период изменился"}: новая норма — ${dailyCalories} ккал`;
}

// ---------------------------------------------------------------- workout plan and log

/** The single plan row (PlanEntity id 1). */
export async function savePlan(p: WorkoutPlan) {
  const old = state.data.plans[0];
  await putRow("plans", { id: old?.id ?? 1, json: JSON.stringify(p) });
}

export async function addWorkoutLog(row: Omit<WorkoutLogRow, "id">): Promise<WorkoutLogRow> {
  const saved = { ...row, id: db.nextId(state.data.workoutLogs) } as WorkoutLogRow;
  await putRow("workoutLogs", saved);
  return saved;
}

export async function deleteWorkoutLog(id: number) {
  await db.remove("workoutLogs", id);
  set({ data: { ...state.data, workoutLogs: state.data.workoutLogs.filter((l) => l.id !== id) } });
}

// ---------------------------------------------------------------- weight (ProgressRepository)

/** One weight per day (a second record for the day replaces the first); any past date. */
export async function addWeight(kg: number, day = epochDay()) {
  const rounded = Math.round(kg * 10) / 10;
  const sameDay = state.data.weights.filter((w) => w.epochDay === day);
  for (const w of sameDay) await db.remove("weights", w.id);
  const rest = state.data.weights.filter((w) => w.epochDay !== day);
  const row = { id: db.nextId(state.data.weights), epochDay: day, createdAt: Date.now(), kg: rounded };
  await db.put("weights", row);
  set({ data: { ...state.data, weights: [...rest, row] } });
  await syncProfileWeight();
}

export async function deleteWeight(id: number) {
  await db.remove("weights", id);
  set({ data: { ...state.data, weights: state.data.weights.filter((w) => w.id !== id) } });
  await syncProfileWeight();
}

/** The questionnaire weight follows the latest-dated weigh-in, without touching updatedAt. */
async function syncProfileWeight() {
  const p = profileOf(state);
  if (!p || !state.data.weights.length) return;
  const kg = currentWeight(state, p);
  if (kg !== p.weightKg) await saveProfileQuiet({ ...p, weightKg: kg });
}

// ---------------------------------------------------------------- steps (healthDays) and achievements

/**
 * Steps per day typed in or copied from the iPhone «Команды» app. Band data from an Android copy in the same
 * row (sleep, pulse…) stays; null clears the steps, and a row left with nothing is removed.
 */
export async function setSteps(entries: { day: number; steps: number | null }[]) {
  if (!entries.length) return;
  const now = Date.now();
  const byDay = new Map(state.data.healthDays.map((h) => [h.epochDay, h]));
  const put: HealthDayRow[] = [];
  const del: number[] = [];
  for (const { day, steps } of entries) {
    const old = byDay.get(day);
    const row: HealthDayRow = old
      ? { ...old, steps, updatedAt: now }
      : { epochDay: day, steps, distanceKm: null, activeKcal: null, sleepMinutes: null, restingHr: null, hrAvg: null, updatedAt: now };
    const empty = row.steps == null && row.distanceKm == null && row.activeKcal == null && row.sleepMinutes == null && row.restingHr == null && row.hrAvg == null;
    if (empty) { if (old) del.push(day); byDay.delete(day); } else { put.push(row); byDay.set(day, row); }
  }
  if (put.length) await db.putMany("healthDays", put);
  for (const d of del) await db.remove("healthDays", d);
  set({ data: { ...state.data, healthDays: [...byDay.values()] } });
}

/** Saves newly earned achievements (already earned ones keep their date). */
export async function unlockAchievements(ids: string[], seen = false) {
  const have = new Set(state.data.achievements.map((x) => x.id));
  const now = Date.now();
  const fresh: AchievementRow[] = ids.filter((id) => !have.has(id)).map((id) => ({ id, unlockedAt: now, seen }));
  if (!fresh.length) return;
  await db.putMany("achievements", fresh);
  set({ data: { ...state.data, achievements: [...state.data.achievements, ...fresh] } });
}

export async function markAchievementsSeen(ids: string[]) {
  const rows = state.data.achievements.filter((x) => ids.includes(x.id) && !x.seen).map((x) => ({ ...x, seen: true }));
  if (!rows.length) return;
  await db.putMany("achievements", rows);
  const byId = new Map(rows.map((r) => [r.id, r]));
  set({ data: { ...state.data, achievements: state.data.achievements.map((x) => byId.get(x.id) ?? x) } });
}

/** A starred answer of «Разбор с ИИ»; returns its id. */
export async function addAdvisorFavorite(question: string, text: string): Promise<number> {
  const row: AdvisorFavoriteRow = { id: db.nextId(state.data.advisorFavorites), createdAt: Date.now(), question, text, quoteIds: "" };
  await db.put("advisorFavorites", row);
  set({ data: { ...state.data, advisorFavorites: [...state.data.advisorFavorites, row] } });
  return row.id;
}

export async function deleteAdvisorFavorite(id: number) {
  await db.remove("advisorFavorites", id);
  set({ data: { ...state.data, advisorFavorites: state.data.advisorFavorites.filter((f) => f.id !== id) } });
}

/** A weekly correction («Итоги недели»), applied or not (ProgressRepository.addReview). */
export async function addReview(week: number, json: string, createdAt = Date.now()) {
  const row: ReviewRow = { id: db.nextId(state.data.reviews), createdAt, week, json };
  await db.put("reviews", row);
  set({ data: { ...state.data, reviews: [...state.data.reviews, row] } });
}

/** Android-compatible setting (goes into the backup). undefined removes it. */
export async function setPref(key: string, value: string | undefined) {
  const prefs = { ...state.prefs };
  if (value === undefined) delete prefs[key];
  else prefs[key] = value;
  await db.setKv("prefs", prefs);
  set({ prefs });
}

export function exportBackup(): string {
  return makeBackup(state.data, state.prefs);
}

export async function markBackupDone() {
  const now = Date.now();
  await db.setKv("lastBackupAt", now);
  set({ lastBackupAt: now });
}

export async function snoozeBackup(days = 7) {
  const until = Date.now() + days * 86_400_000;
  await db.setKv("backupSnoozeUntil", until);
  set({ backupSnoozeUntil: until });
}

/** Replaces everything with the file's data. Returns a short summary. */
export async function importBackup(text: string): Promise<string> {
  const r = readBackup(text);
  await db.replaceAll(r.data, r.prefs);
  set({ data: r.data, prefs: r.prefs });
  // The file itself is a fresh copy: no need to nag right after a restore.
  await markBackupDone();
  return r.summary;
}

/** «Пора сделать копию»: there is data, and no copy (or no reminder) for a week. */
export function backupDue(s: State, now = Date.now()): boolean {
  if (!hasData(s)) return false;
  if (now < s.backupSnoozeUntil) return false;
  return now - s.lastBackupAt >= 7 * 86_400_000;
}
