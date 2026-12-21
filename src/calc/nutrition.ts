// Port of domain/NutritionCalc.kt.
import { ACTIVITY_FACTOR, GLASS_ML, type Goal, type Profile, type ProfileAnalysis, type Sex } from "../model";

export function bmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === "MALE" ? base + 5 : base - 161;
}

export const tdee = (p: Profile) => bmr(p.sex, p.weightKg, p.heightCm, p.age) * ACTIVITY_FACTOR[p.activity];

export function goalFactor(goal: Goal): number {
  switch (goal) {
    case "LOSE_WEIGHT": return 0.8;
    case "RECOMP": return 0.9;
    case "GAIN_MUSCLE": return 1.1;
    default: return 1.0;
  }
}

export const minCalories = (sex: Sex) => (sex === "MALE" ? 1500 : 1200);

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

export const dailyCalories = (p: Profile) => roundTo(Math.max(tdee(p) * goalFactor(p.goal), minCalories(p.sex)), 10);

export function proteinPerKg(goal: Goal): number {
  switch (goal) {
    case "RECOMP": return 2.0;
    case "LOSE_WEIGHT": case "GAIN_MUSCLE": return 1.8;
    case "KEEP_FIT": case "ENDURANCE": return 1.4;
    default: return 1.2;
  }
}

export function macros(p: Profile, calories: number) {
  const proteinG = Math.round(proteinPerKg(p.goal) * p.weightKg);
  const fatG = Math.round(Math.max(0.8 * p.weightKg, (calories * 0.25) / 9));
  const carbsG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, fatG, carbsG };
}

export function waterMl(p: Profile): number {
  let ml = 30 * p.weightKg;
  if (p.trainingDaysPerWeek >= 3) ml += 400;
  if (p.activity === "HIGH" || p.activity === "VERY_HIGH") ml += 300;
  return Math.min(4500, Math.max(1500, roundTo(ml, GLASS_ML)));
}

export const glasses = (ml: number) => Math.ceil(ml / GLASS_ML);

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function bmiCategory(v: number): string {
  if (v < 18.5) return "недостаток веса";
  if (v < 25) return "норма";
  if (v < 30) return "избыточный вес";
  return "ожирение";
}

export function weeklyChangeKg(p: Profile): number {
  switch (p.goal) {
    case "LOSE_WEIGHT": return -Math.round(Math.min(p.weightKg * 0.007, 0.8) * 10) / 10;
    case "RECOMP": return -0.2;
    case "GAIN_MUSCLE": return 0.25;
    default: return 0;
  }
}

/** Formula norms without the three paces (they come with the questionnaire stage). */
export function baseAnalysis(p: Profile): ProfileAnalysis {
  const calories = dailyCalories(p);
  const m = macros(p, calories);
  const b = bmi(p.weightKg, p.heightCm);
  return {
    summary: `Нормы рассчитаны по формуле Миффлина — Сан-Жеора без ИИ. ИМТ ${b} (${bmiCategory(b)}). Чтобы получить персональный разбор, нажмите «Пересчитать с ИИ».`,
    bmi: b, dailyCalories: calories, proteinG: m.proteinG, fatG: m.fatG, carbsG: m.carbsG, waterMl: waterMl(p),
    weeklyWeightChangeKg: weeklyChangeKg(p), recommendations: [], warnings: [], byAi: false, createdAt: 0,
    paces: [], pace: null, termVerdict: "", termComment: "", realisticWeeks: null, manual: false, forWeightKg: null,
  };
}
