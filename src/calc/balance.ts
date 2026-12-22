// Port of domain/Balance.kt.
import { ACTIVITY_FACTOR, type HealthDayRow, type Profile, type ProfileAnalysis } from "../model";
import {
  advice, dayNorm, energyToday, restingPerDay, total, usual,
  type ActivityAdvice, type AppWorkout, type BandSession, type DayNormValue, type EnergyDay,
} from "./energy";
import { bmr, dailyCalories, macros, weeklyChangeKg } from "./nutrition";
import { extra, formulaWeight } from "./women";

export const KCAL_PER_KG = 7700;

export interface DayBalance {
  day: number; energy: EnergyDay; eaten: number; norm: number; dayNorm: DayNormValue; expectedSpend: number;
  goal: number; gain: boolean; isToday: boolean; usual: { kcal: number; days: number } | null; advice: ActivityAdvice | null;
}

export const spent = (b: DayBalance) => total(b.energy);
export const value = (b: DayBalance) => (b.gain ? b.eaten - spent(b) : spent(b) - b.eaten);

/** Today: the balance at the end of the day if nothing more is eaten; other days = value. */
export function projected(b: DayBalance): number {
  if (!b.isToday) return value(b);
  const s = Math.max(b.expectedSpend, spent(b));
  return b.gain ? b.eaten - s : s - b.eaten;
}

export const isGain = (p: Profile, a: ProfileAnalysis | null) => p.goal === "GAIN_MUSCLE" || (a?.weeklyWeightChangeKg ?? 0) > 0.05;

const roundTo10 = (v: number) => Math.round(v / 10) * 10;

export function goalOf(p: Profile, a: ProfileAnalysis | null, expected: number, norm: number): number {
  const gain = isGain(p, a);
  if (a?.manual) return roundTo10(Math.max(0, gain ? norm - expected : expected - norm));
  const weekly = a?.weeklyWeightChangeKg ?? weeklyChangeKg(p);
  return roundTo10(Math.round((Math.abs(weekly) * KCAL_PER_KG) / 7));
}

export function expectedSpend(p: Profile, weightKg: number, usualActivity: number | null, day?: number): number {
  const w = formulaWeight(p, weightKg, day);
  const rest = restingPerDay(p.sex, w, p.heightCm, p.age) + extra(p, day).kcal;
  const act = usualActivity ?? Math.round(bmr(p.sex, w, p.heightCm, p.age) * (ACTIVITY_FACTOR[p.activity] - 1));
  return rest + act;
}

export interface BandToday { activeKcal: number | null; steps: number | null; sessions: BandSession[] }

/** Seconds of LocalTime.MAX / 86400: a finished day. */
const FULL_DAY = 86_399.999999999 / 86_400;

export function forDay(args: {
  day: number; today: number; now: Date; p: Profile; a: ProfileAnalysis | null; weightKg: number; eaten: number;
  healthDays: HealthDayRow[]; workoutsByDay: Map<number, AppWorkout[]>; bandToday?: BandToday | null; plannedTraining?: boolean;
}): DayBalance {
  const { day, today, now, p, a, weightKg, eaten, healthDays, workoutsByDay } = args;
  const isToday = day === today;
  const stored = healthDays.find((h) => h.epochDay === day);
  const band = isToday && args.bandToday ? args.bandToday : null;
  const fraction = isToday ? (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86_400 : FULL_DAY;
  const energy = energyToday(
    p.sex, formulaWeight(p, weightKg, day), p.heightCm, p.age, fraction,
    band ? band.activeKcal : stored?.activeKcal ?? null,
    band ? band.steps : stored?.steps ?? null,
    band ? band.sessions : [],
    workoutsByDay.get(day) ?? [],
    extra(p, day).kcal,
  );
  const kcalByDay = new Map<number, number>();
  workoutsByDay.forEach((l, d) => kcalByDay.set(d, l.reduce((s, w) => s + w.kcal, 0)));
  const u = usual(healthDays, kcalByDay, weightKg, day);
  const expected = expectedSpend(p, weightKg, u?.kcal ?? null, day);
  const base = a?.dailyCalories ?? dailyCalories(p);
  const workoutKcal = [...energy.workouts, ...energy.workoutsByBand].reduce((s, w) => s + w.kcal, 0);
  const dn = dayNorm(p, base, a?.carbsG ?? macros(p, base).carbsG, (args.plannedTraining ?? false) || workoutKcal > 0, workoutKcal);
  return {
    day, energy, eaten, norm: dn.kcal, dayNorm: dn, expectedSpend: expected, goal: goalOf(p, a, expected, base),
    gain: isGain(p, a), isToday, usual: u, advice: advice(energy, u?.kcal ?? null, isToday ? now.getHours() : 23),
  };
}
