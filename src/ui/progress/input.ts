// Everything «Прогресс» and the achievements are computed from, read from the app state (ProgressViewModel.input).
import type { LogData, ProgressInput, Totals, WeightPoint } from "../../calc/progress";
import { epochDay } from "../../dates";
import type { WorkoutResult } from "../../model";
import { analysisOf, planOf, profileOf, type State } from "../../store";

export function logsOf(s: State): LogData[] {
  return s.data.workoutLogs.map((l) => {
    let exercises: WorkoutResult["exercises"] = [];
    try { exercises = (JSON.parse(l.json) as WorkoutResult).exercises ?? []; } catch { /* a damaged record counts without sets */ }
    return { epochDay: l.epochDay, kcal: l.kcal, minutes: Math.trunc((l.finishedAt - l.startedAt) / 60_000), exercises };
  });
}

export function progressInput(s: State, today = epochDay()): ProgressInput {
  const p = profileOf(s);
  const a = analysisOf(s);
  const food = new Map<number, Totals>();
  for (const f of s.data.food) {
    const t = food.get(f.epochDay) ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 };
    t.kcal += f.kcal; t.protein += f.protein; t.fat += f.fat; t.carbs += f.carbs;
    food.set(f.epochDay, t);
  }
  const water = new Map<number, number>();
  for (const w of s.data.water) water.set(w.epochDay, (water.get(w.epochDay) ?? 0) + w.ml);
  // the latest weigh-in of each day
  const byDay = new Map<number, { createdAt: number; kg: number }>();
  for (const w of s.data.weights) {
    const old = byDay.get(w.epochDay);
    if (!old || w.createdAt > old.createdAt) byDay.set(w.epochDay, w);
  }
  const weights: WeightPoint[] = [...byDay.entries()].map(([d, w]) => ({ epochDay: d, kg: w.kg }));
  return {
    today,
    plan: planOf(s),
    goal: p?.goal ?? null,
    targetKg: p?.targetWeightKg ?? null,
    profileKg: p && p.weightKg > 0 ? p.weightKg : null,
    kcalNorm: a?.dailyCalories ?? null,
    waterNormMl: a?.waterMl ?? null,
    logs: logsOf(s),
    food, water, weights,
    health: s.data.healthDays,
    reviewsApplied: s.data.reviews.length,
    macroNorm: a ? { kcal: a.dailyCalories, protein: a.proteinG, fat: a.fatG, carbs: a.carbsG } : null,
  };
}
