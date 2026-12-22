// Port of domain/Paces.kt and the goal helpers of Profile.kt.
import type { Pace, PaceOption, Profile, ProfileAnalysis } from "../model";
import { macros, minCalories, tdee } from "./nutrition";
import { MAX_LOSS_FEEDING, womanState } from "./women";

export const KCAL_PER_KG = 7700;
export const MAX_LOSS_SHARE = 0.01;
export const MIN_WEEKS = 2;
export const MAX_WEEKS = 104;
export const MIN_RATE = 0.1;
export const MAX_GAIN = 0.5;
export const SLOW_LOSS = 0.25;
export const RATE_STEP = 0.05;

export const REALISTIC = "REALISTIC";
export const HARD = "HARD";
export const DANGEROUS = "DANGEROUS";

const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const inRange = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

export const needsTargetWeight = (p: Profile) => p.goal === "LOSE_WEIGHT" || p.goal === "RECOMP" || p.goal === "GAIN_MUSCLE";

/** Term in weeks; profiles from before 1.9 have months only. */
export const weeksOf = (p: Profile) => clampN(p.goalWeeks ?? Math.round(p.goalMonths * 4.345), MIN_WEEKS, MAX_WEEKS);

export function rates(goal: string): Partial<Record<Pace, number>> {
  switch (goal) {
    case "LOSE_WEIGHT": return { COMFORT: 0.005, MEDIUM: 0.0075, FAST: 0.01 };
    case "RECOMP": return { COMFORT: 0.0025, MEDIUM: 0.004, FAST: 0.005 };
    case "GAIN_MUSCLE": return { COMFORT: 0.0015, MEDIUM: 0.0025, FAST: 0.004 };
    default: return {};
  }
}

/** Fastest safe loss, kg a week: 1 % of the weight, and not more than 0.5 while breastfeeding. */
export const maxLoss = (p: Profile) =>
  Math.min(MAX_LOSS_SHARE * p.weightKg, womanState(p) === "BREASTFEEDING" ? MAX_LOSS_FEEDING : Infinity);

export const hasPaces = (p: Profile) => needsTargetWeight(p) && p.targetWeightKg != null && p.weightKg > 0;

function direction(p: Profile): number {
  if (p.goal === "GAIN_MUSCLE") return 1;
  if (p.goal === "LOSE_WEIGHT" || p.goal === "RECOMP") return -1;
  return 0;
}

export const remainingKg = (p: Profile) => Math.abs((p.targetWeightKg ?? p.weightKg) - p.weightKg);

export function weeksFor(p: Profile, kgPerWeek: number): number {
  const rem = remainingKg(p);
  if (rem < 0.05) return MIN_WEEKS;
  if (Math.abs(kgPerWeek) < 0.01) return 104;
  return clampN(Math.ceil(rem / Math.abs(kgPerWeek)), 1, 104);
}

export function formula(p: Profile): PaceOption[] {
  if (!hasPaces(p)) return [];
  const dir = direction(p);
  const t = tdee(p);
  const out: PaceOption[] = [];
  for (const pace of ["FAST", "MEDIUM", "COMFORT"] as Pace[]) {
    const share = rates(p.goal)[pace];
    if (share == null) continue;
    const kgWeek = dir * share * p.weightKg;
    const kcal = t + (kgWeek * KCAL_PER_KG) / 7;
    out.push(clamp(p, { pace, dailyCalories: Math.round(kcal), proteinG: 0, fatG: 0, carbsG: 0, kgPerWeek: kgWeek, weeks: 0 }));
  }
  return out;
}

/** Makes any option (AI or formula) safe and consistent. */
export function clamp(p: Profile, o: PaceOption): PaceOption {
  const t = tdee(p);
  const minKcal = minCalories(p);
  let rate = o.kgPerWeek;
  const dir = direction(p);
  if (dir !== 0 && rate * dir <= 0) rate = dir * 0.0025 * p.weightKg;
  if (rate < -maxLoss(p)) rate = -maxLoss(p);
  if (rate > MAX_GAIN) rate = MAX_GAIN;
  let kcal = inRange(o.dailyCalories, 800, 7000) ? o.dailyCalories : Math.round(t + (rate * KCAL_PER_KG) / 7);
  const kcalForRate = t + (rate * KCAL_PER_KG) / 7;
  if (Math.abs(kcal - kcalForRate) > 400) kcal = Math.round(kcalForRate);
  if (kcal < minKcal) {
    kcal = minKcal;
    rate = ((kcal - t) * 7) / KCAL_PER_KG;
    if (dir < 0 && rate > -0.05) rate = -0.05;
  }
  kcal = Math.round(kcal / 10) * 10;
  const m = macros(p, kcal);
  const ok = (v: number, def: number, lo: number, hi: number) => (inRange(v, lo, hi) ? v : def);
  const protein = ok(o.proteinG, m.proteinG, 30, 400);
  const fat = ok(o.fatG, m.fatG, 20, 300);
  const carbs = inRange(o.carbsG, 0, 900) && Math.abs(protein * 4 + fat * 9 + o.carbsG * 4 - kcal) < 150
    ? o.carbsG
    : Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const r = Math.round(rate * 100) / 100;
  return { pace: o.pace, dailyCalories: kcal, proteinG: protein, fatG: fat, carbsG: carbs, kgPerWeek: r, weeks: weeksFor(p, r) };
}

export function verdict(p: Profile): string {
  if (!hasPaces(p)) return "";
  const perWeekShare = remainingKg(p) / weeksOf(p) / p.weightKg;
  if (direction(p) < 0) {
    if (perWeekShare * p.weightKg > maxLoss(p) + 1e-9) return DANGEROUS;
    if (perWeekShare > 0.0075) return HARD;
    return REALISTIC;
  }
  if (perWeekShare > 0.005) return DANGEROUS;
  if (perWeekShare > 0.0025) return HARD;
  return REALISTIC;
}

export const realisticWeeks = (p: Profile) => formula(p).find((o) => o.pace === "MEDIUM")?.weeks ?? null;

export function verdictLabel(v: string): string {
  if (v === REALISTIC) return "реальный";
  if (v === HARD) return "жёсткий, но безопасный";
  if (v === DANGEROUS) return "опасен для здоровья";
  return "";
}

export const apply = (a: ProfileAnalysis, o: PaceOption): ProfileAnalysis => ({
  ...a, dailyCalories: o.dailyCalories, proteinG: o.proteinG, fatG: o.fatG, carbsG: o.carbsG,
  weeklyWeightChangeKg: o.kgPerWeek, pace: o.pace, manual: false,
});

export function maxRate(p: Profile): number {
  if (direction(p) > 0) return MAX_GAIN;
  const byKcal = ((tdee(p) - minCalories(p)) * 7) / KCAL_PER_KG;
  const m = Math.min(maxLoss(p), byKcal);
  return Math.max(Math.floor(m / RATE_STEP) * RATE_STEP, MIN_RATE);
}

export function defaultRate(p: Profile): number {
  if (p.paceKgPerWeek != null) return clampN(p.paceKgPerWeek, MIN_RATE, maxRate(p));
  const share = rates(p.goal).MEDIUM ?? 0.005;
  const r = Math.round((share * p.weightKg) / RATE_STEP) * RATE_STEP;
  return clampN(r, MIN_RATE, maxRate(p));
}

export const tooSlow = (p: Profile, rate: number) => direction(p) < 0 && rate < SLOW_LOSS - 1e-9;

export function paceOf(p: Profile, rate: number): Pace {
  const share = rate / Math.max(p.weightKg, 1);
  if (direction(p) > 0) return rate >= 0.35 ? "FAST" : rate >= 0.2 ? "MEDIUM" : "COMFORT";
  return share >= 0.0085 ? "FAST" : share >= 0.006 ? "MEDIUM" : "COMFORT";
}

export function custom(p: Profile, rate: number): PaceOption {
  const dir = direction(p);
  const r = clampN(rate, MIN_RATE, maxRate(p));
  const kgWeek = dir * r;
  const kcal = tdee(p) + (kgWeek * KCAL_PER_KG) / 7;
  return clamp(p, { pace: paceOf(p, r), dailyCalories: Math.round(kcal), proteinG: 0, fatG: 0, carbsG: 0, kgPerWeek: kgWeek, weeks: 0 });
}

export function applyRate(a: ProfileAnalysis, p: Profile, rate: number): ProfileAnalysis {
  const o = custom(p, rate);
  const protein = inRange(a.proteinG, 30, 400) ? a.proteinG : o.proteinG;
  const fat = inRange(a.fatG, 20, 300) ? a.fatG : o.fatG;
  const carbs = Math.max(0, Math.round((o.dailyCalories - protein * 4 - fat * 9) / 4));
  return apply(a, { ...o, proteinG: protein, fatG: fat, carbsG: carbs });
}

export const weeksForRate = (p: Profile, rate: number) => clampN(weeksFor(p, rate), MIN_WEEKS, MAX_WEEKS);

export function complete(p: Profile, ai: PaceOption[]): PaceOption[] {
  if (!hasPaces(p)) return [];
  const f = new Map(formula(p).map((o) => [o.pace, o]));
  const out: PaceOption[] = [];
  for (const pace of ["FAST", "MEDIUM", "COMFORT"] as Pace[]) {
    const fromAi = ai.find((o) => o.pace === pace);
    const v = fromAi ? clamp(p, fromAi) : f.get(pace);
    if (v) out.push(v);
  }
  return out;
}

/** GoalViews.withRate: the slider pace fixes the term from today. */
export const withRate = (p: Profile, rate: number, today: number): Profile =>
  ({ ...p, paceKgPerWeek: rate, goalWeeks: weeksForRate(p, rate), goalStartEpochDay: today });

// ---- Profile.kt checks
const fmtKg = (d: number) => (d % 1 === 0 ? String(d) : String(d).replace(".", ","));

export function basicErrors(p: Profile): string[] {
  const e: string[] = [];
  if (!p.name.trim()) e.push("Укажите имя");
  if (!inRange(p.age, 12, 100)) e.push("Возраст — от 12 до 100 лет");
  if (!inRange(p.heightCm, 120, 230)) e.push("Рост — от 120 до 230 см");
  if (!inRange(p.weightKg, 30, 300)) e.push("Вес — от 30 до 300 кг");
  if (p.waistCm != null && !inRange(p.waistCm, 40, 200)) e.push("Обхват талии — от 40 до 200 см");
  return e;
}

export function goalErrors(p: Profile): string[] {
  const e: string[] = [];
  const t = p.targetWeightKg;
  if (needsTargetWeight(p) && t == null) e.push(p.goal === "RECOMP" ? "Укажите, на каком весе вы хотите рельеф" : "Укажите желаемый вес");
  if (t != null && !inRange(t, 30, 300)) e.push("Желаемый вес — от 30 до 300 кг");
  if (t != null && inRange(t, 30, 300) && p.weightKg > 0) {
    if (p.goal === "LOSE_WEIGHT" && t >= p.weightKg) e.push(`Для похудения желаемый вес должен быть меньше текущего (${fmtKg(p.weightKg)} кг)`);
    if (p.goal === "RECOMP" && t > p.weightKg) e.push(`Для рельефа вес должен быть не больше текущего (${fmtKg(p.weightKg)} кг)`);
    if (p.goal === "GAIN_MUSCLE" && t <= p.weightKg) e.push(`Для набора мышц желаемый вес должен быть больше текущего (${fmtKg(p.weightKg)} кг)`);
  }
  return e;
}

export const placeErrors = (p: Profile) => (p.locations.length === 0 ? ["Выберите хотя бы одно место тренировок"] : []);
