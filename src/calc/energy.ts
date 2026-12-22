// Port of domain/EnergyCalc.kt and domain/DayNorm.kt.
import type { HealthDayRow, Profile, Sex } from "../model";
import { bmr, minCalories } from "./nutrition";

export interface AppWorkout { title: string; kcal: number; startedAt: number; finishedAt: number }
export interface BandSession { start: number; end: number }

export interface EnergyDay {
  restSoFar: number; restFullDay: number; bandActive: number | null; steps: number | null; stepsKcal: number | null;
  workouts: AppWorkout[]; workoutsByBand: AppWorkout[]; weightKg: number;
}

export const movement = (e: EnergyDay) => e.bandActive ?? e.stepsKcal ?? 0;
export const activity = (e: EnergyDay) => movement(e) + e.workouts.reduce((s, w) => s + w.kcal, 0);
export const total = (e: EnergyDay) => e.restSoFar + activity(e);

export type ActivityAdvice =
  | { kind: "more"; extra: number; usual: number }
  | { kind: "less"; missing: number; usual: number };

export const COMPARE_DAYS = 14;
export const MIN_DAYS = 5;

export const restingPerDay = (sex: Sex, w: number, h: number, age: number) => Math.round(bmr(sex, w, h, age));
export const stepsKcal = (steps: number, weightKg: number) => Math.round(steps * weightKg * 0.0005);

export const overlaps = (w: AppWorkout, s: BandSession) =>
  w.startedAt > 0 && w.finishedAt > w.startedAt && w.startedAt < s.end && s.start < w.finishedAt;

/** [fraction] = part of the day passed (≈1 for a finished day). */
export function energyToday(
  sex: Sex, weightKg: number, heightCm: number, age: number, fraction: number,
  bandActive: number | null, steps: number | null, bandSessions: BandSession[], appWorkouts: AppWorkout[], extraRest = 0,
): EnergyDay {
  const restDay = restingPerDay(sex, weightKg, heightCm, age) + extraRest;
  const byBand = appWorkouts.filter((w) => bandActive != null && bandSessions.some((s) => overlaps(w, s)));
  const own = appWorkouts.filter((w) => !byBand.includes(w));
  const noBand = bandActive == null || bandActive <= 0;
  return {
    restSoFar: Math.round(restDay * fraction),
    restFullDay: restDay,
    bandActive: noBand ? null : bandActive,
    steps,
    stepsKcal: noBand && steps != null && steps > 0 ? stepsKcal(steps, weightKg) : null,
    workouts: own,
    workoutsByBand: byBand,
    weightKg,
  };
}

export function usual(history: HealthDayRow[], workoutKcal: Map<number, number>, weightKg: number, today: number): { kcal: number; days: number } | null {
  const days: number[] = [];
  for (const h of history) {
    if (h.epochDay < today - COMPARE_DAYS || h.epochDay >= today) continue;
    const move = h.activeKcal != null && h.activeKcal > 0 ? h.activeKcal
      : h.steps != null && h.steps > 0 ? stepsKcal(h.steps, weightKg) : null;
    if (move == null) continue;
    days.push(move + (workoutKcal.get(h.epochDay) ?? 0));
  }
  if (days.length < MIN_DAYS) return null;
  return { kcal: Math.round(days.reduce((a, b) => a + b, 0) / days.length), days: days.length };
}

const roundTo10 = (v: number) => Math.round(v / 10) * 10;

export function advice(day: EnergyDay, usualKcal: number | null, hour: number): ActivityAdvice | null {
  if (usualKcal == null) return null;
  const comparable = movement(day) + [...day.workouts, ...day.workoutsByBand].reduce((s, w) => s + w.kcal, 0);
  const diff = comparable - usualKcal;
  if (diff >= 50) return { kind: "more", extra: roundTo10(diff), usual: usualKcal };
  if (hour >= 18 && diff <= -100) return { kind: "less", missing: roundTo10(-diff), usual: usualKcal };
  return null;
}

// ---- DayNorm.kt
export interface DayNormValue { kcal: number; carbsG: number; delta: number; note: string | null }

export const sessionKcal = (p: Profile) => Math.round((5.0 * p.weightKg * p.sessionMinutes) / 60.0);
export const averageWorkoutKcal = (p: Profile) => Math.round((sessionKcal(p) * p.trainingDaysPerWeek) / 7.0);
export const swing = (base: number) => Math.round((base * 0.15) / 10) * 10;

export function trainingDayKcal(p: Profile, base: number): number {
  const n = p.trainingDaysPerWeek;
  if (n < 1 || n > 6) return base;
  return base + Math.round((swing(base) * (7 - n)) / 7);
}

export function restDayKcal(p: Profile, base: number): number {
  const n = p.trainingDaysPerWeek;
  if (n < 1 || n > 6) return base;
  return Math.max(minCalories(p), base - Math.round((swing(base) * n) / 7));
}

export const baseWithoutWorkouts = (p: Profile, base: number) => Math.max(minCalories(p), base - averageWorkoutKcal(p));

export function dayNorm(p: Profile, base: number, carbs: number, trainingDay: boolean, workoutKcal: number): DayNormValue {
  const kcal = p.addWorkoutKcal ? baseWithoutWorkouts(p, base) + workoutKcal
    : p.moreOnTrainingDays ? (trainingDay ? trainingDayKcal(p, base) : restDayKcal(p, base))
    : base;
  const delta = kcal - base;
  const note = p.addWorkoutKcal && workoutKcal > 0 ? `+${workoutKcal} ккал за тренировку`
    : p.addWorkoutKcal ? "без тренировки"
    : p.moreOnTrainingDays && delta !== 0 ? (trainingDay ? "день тренировки" : "день отдыха")
    : null;
  return { kcal, carbsG: Math.max(0, carbs + Math.round(delta / 4)), delta, note };
}
