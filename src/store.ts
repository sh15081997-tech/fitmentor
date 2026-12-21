// The whole app state in memory (the data is small), mirrored to IndexedDB on every change.
import { useLayoutEffect, useState } from "preact/hooks";
import { makeBackup, readBackup } from "./backup";
import { epochDay } from "./dates";
import * as db from "./db";
import type { TableName, Tables } from "./db";
import { DEFAULT_PROFILE, GLASS_ML, type Profile, type ProfileAnalysis, type WorkoutPlan } from "./model";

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
