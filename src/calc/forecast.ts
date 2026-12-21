// Port of domain/Forecast.kt and NutritionCalc.localAnalysis.
import type { Pace, Profile, ProfileAnalysis } from "../model";
import { baseAnalysis } from "./nutrition";
import * as Paces from "./paces";

export function localAnalysis(p: Profile, pace?: Pace | null): ProfileAnalysis {
  const paces = Paces.formula(p);
  let a: ProfileAnalysis = {
    ...baseAnalysis(p), paces, termVerdict: Paces.verdict(p), realisticWeeks: Paces.realisticWeeks(p), forWeightKg: p.weightKg,
  };
  const rate = p.paceKgPerWeek;
  if (rate != null && paces.length > 0) a = Paces.apply(a, Paces.custom(p, rate));
  else {
    const o = paces.find((x) => x.pace === (pace ?? "MEDIUM"));
    if (o) a = Paces.apply(a, o);
  }
  return { ...a, createdAt: Date.now() };
}

export interface ForecastPoint { weeks: number; date: Date; weightKg: number; label: string }
export interface WeightForecast { rateKgPerWeek: number; totalWeeks: number; goalDate: Date; points: ForecastPoint[] }

const plusWeeks = (d: Date, w: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + w * 7);

export function forecastRate(p: Profile, a: ProfileAnalysis | null): number | null {
  const target = p.targetWeightKg;
  if (target == null || !Paces.needsTargetWeight(p) || p.weightKg <= 0) return null;
  const diff = target - p.weightKg;
  if (Math.abs(diff) < 0.05) return null;
  const w = a?.weeklyWeightChangeKg;
  if (w != null && Math.sign(w) === Math.sign(diff) && Math.abs(w) >= 0.05) return w;
  return diff / Paces.weeksOf(p);
}

export function buildForecast(p: Profile, a: ProfileAnalysis | null, today = new Date()): WeightForecast | null {
  const r = forecastRate(p, a);
  const target = p.targetWeightKg;
  if (r == null || target == null) return null;
  const total = Math.min(104, Math.max(1, Math.ceil(Math.abs(target - p.weightKg) / Math.abs(r))));
  const at = (w: number) => (w >= total ? target : p.weightKg + r * w);
  const marks: [number, string][] = [[0, "Сегодня"]];
  if (total > 1) marks.push([1, "Через неделю"]);
  if (total > 5) marks.push([4, "Через месяц"]);
  if (total > 16) marks.push([12, "Через 3 месяца"]);
  marks.push([total, "Цель"]);
  return {
    rateKgPerWeek: Math.round(r * 100) / 100,
    totalWeeks: total,
    goalDate: plusWeeks(today, total),
    points: marks.map(([w, label]) => ({ weeks: w, date: plusWeeks(today, w), weightKg: Math.round(at(w) * 10) / 10, label })),
  };
}

export { plusWeeks };
