// «Прогресс»: domain/Progress.kt, ProgressReport.kt (with Achievements), MuscleProgress.kt, WeekBalance.kt,
// the build() of ui/progress/ProgressViewModel.kt, and reading steps copied by an iPhone shortcut.
import { dateOf, epochDay } from "../dates";
import { int } from "../format";
import type { ExerciseResult, Goal, HealthDayRow, Profile, ProfileAnalysis, WorkoutPlan } from "../model";
import { completion, dayOf, mondayOf, perfectWeeksStreak } from "../workouts/schedule";
import type { Muscle } from "../workouts/catalog";
import type { AppWorkout } from "./energy";
import { forDay, spent, value, type DayBalance } from "./balance";

export type Period = "WEEK" | "MONTH" | "YEAR" | "ALL";
export const PERIODS: { id: Period; label: string; days: number | null }[] = [
  { id: "WEEK", label: "Неделя", days: 7 },
  { id: "MONTH", label: "Месяц", days: 30 },
  { id: "YEAR", label: "Год", days: 365 },
  { id: "ALL", label: "Всё время", days: null },
];

export interface DayRange { from: number; to: number }
export const rangeLength = (r: DayRange) => r.to - r.from + 1;
export const inRange = (r: DayRange, d: number) => d >= r.from && d <= r.to;
export const previousRange = (r: DayRange): DayRange => ({ from: r.from - rangeLength(r), to: r.from - 1 });

/** One finished workout, reduced to what statistics need. */
export interface LogData { epochDay: number; kcal: number; minutes: number; exercises: ExerciseResult[] }
export interface WeightPoint { epochDay: number; kg: number }
export interface Totals { kcal: number; protein: number; fat: number; carbs: number }
/** A value per chart bucket (day, week or month); null = nothing recorded. */
export interface SeriesPoint { startDay: number; value: number | null }
export type Bucket = "DAY" | "WEEK" | "MONTH";
export interface ExerciseSession { epochDay: number; bestKg: number; bestReps: number; e1rm: number }
export interface PersonalRecord { name: string; kg: number; reps: number; epochDay: number; firstKg: number }

// ---------------------------------------------------------------- ranges

export function range(period: Period, today: number, earliestDay: number | null): DayRange {
  const days = PERIODS.find((p) => p.id === period)!.days;
  return { from: days == null ? Math.min(earliestDay ?? today, today) : today - days + 1, to: today };
}

export function bucketFor(r: DayRange): Bucket {
  const n = rangeLength(r);
  return n <= 62 ? "DAY" : n <= 7 * 60 ? "WEEK" : "MONTH";
}

const firstOfMonth = (day: number) => { const d = dateOf(day); return epochDay(new Date(d.getFullYear(), d.getMonth(), 1)); };

function bucketStart(day: number, bucket: Bucket): number {
  return bucket === "DAY" ? day : bucket === "WEEK" ? mondayOf(day) : firstOfMonth(day);
}

/** Groups daily values into buckets; [average] = mean of present days, else sum. Empty buckets → null. */
export function series(r: DayRange, daily: Map<number, number>, bucket: Bucket = bucketFor(r), average = true): SeriesPoint[] {
  const starts: number[] = [];
  for (let d = r.from; d <= r.to; d++) {
    const s = bucketStart(d, bucket);
    if (starts[starts.length - 1] !== s) starts.push(s);
  }
  const grouped = new Map<number, number[]>();
  daily.forEach((v, d) => {
    if (!inRange(r, d)) return;
    const s = bucketStart(d, bucket);
    const list = grouped.get(s) ?? [];
    list.push(v);
    grouped.set(s, list);
  });
  return starts.map((s) => {
    const v = grouped.get(s);
    return { startDay: s, value: v ? (average ? v.reduce((a, b) => a + b, 0) / v.length : v.reduce((a, b) => a + b, 0)) : null };
  });
}

// ---------------------------------------------------------------- sets

/** First whole number in "8–10", "12", "45 сек" … */
export function repsOf(s: string): number | null {
  const m = /\d+/.exec(s);
  return m ? Number(m[0]) : null;
}

export function kgOf(s: string): number | null {
  const t = s.replace(",", ".").trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export function tonnage(log: LogData): number {
  let sum = 0;
  for (const ex of log.exercises) {
    for (const s of ex.sets) {
      if (!s.done) continue;
      const kg = kgOf(s.weightKg) ?? 0;
      const reps = repsOf(s.reps) ?? 0;
      if (kg > 0 && reps > 0) sum += kg * reps;
    }
  }
  return sum;
}

/** Epley estimate of the one-rep max. */
export const e1rm = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30));

export const round1 = (d: number) => Math.round(d * 10) / 10;

// ---------------------------------------------------------------- weight

/** Least-squares slope of weight in kg per week over the last [windowDays]; null if too little data. */
export function weeklyTrend(points: WeightPoint[], today: number, windowDays = 28): number | null {
  const p = points.filter((x) => x.epochDay > today - windowDays).sort((a, b) => a.epochDay - b.epochDay);
  if (p.length < 2 || p[p.length - 1].epochDay - p[0].epochDay < 5) return null;
  const mx = p.reduce((a, x) => a + x.epochDay, 0) / p.length;
  const my = p.reduce((a, x) => a + x.kg, 0) / p.length;
  let num = 0, den = 0;
  for (const x of p) {
    num += (x.epochDay - mx) * (x.kg - my);
    den += (x.epochDay - mx) ** 2;
  }
  return den === 0 ? null : (num / den) * 7;
}

/** Epoch day the target is reached at the current pace, or null if not moving towards it. */
export function forecast(currentKg: number, targetKg: number, kgPerWeek: number | null, today: number): number | null {
  if (kgPerWeek == null || Math.abs(kgPerWeek) < 0.02) return null;
  const diff = targetKg - currentKg;
  if (Math.abs(diff) < 0.1) return today;
  if (diff * kgPerWeek <= 0) return null;
  const weeks = diff / kgPerWeek;
  if (weeks > 520) return null;
  return today + Math.round(weeks * 7);
}

// ---------------------------------------------------------------- streaks

/** Consecutive days ending today (or yesterday, if today isn't done yet) that satisfy the predicate. */
export function currentStreak(today: number, ok: (d: number) => boolean): number {
  let day = ok(today) ? today : today - 1;
  let n = 0;
  while (ok(day)) { n++; day--; }
  return n;
}

export function bestStreak(days: Iterable<number>): number {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  let best = 1, run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** Planned workout days in a calendar month (year, month 0..11), including the future. */
export function plannedInMonth(plan: WorkoutPlan | null, year: number, month: number): Set<number> {
  const out = new Set<number>();
  if (!plan) return out;
  const first = epochDay(new Date(year, month, 1));
  const last = epochDay(new Date(year, month + 1, 0));
  for (let d = first; d <= last; d++) if (dayOf(plan, d).workouts.length) out.add(d);
  return out;
}

// ---------------------------------------------------------------- exercises

export function exerciseHistory(logs: LogData[]): Map<string, ExerciseSession[]> {
  const out = new Map<string, ExerciseSession[]>();
  for (const log of [...logs].sort((a, b) => a.epochDay - b.epochDay)) {
    for (const ex of log.exercises) {
      let best: [number, number, number] | null = null;
      for (const s of ex.sets) {
        if (!s.done) continue;
        const kg = kgOf(s.weightKg) ?? 0;
        const reps = repsOf(s.reps) ?? 0;
        if (!(reps > 0 || kg > 0)) continue;
        if (!best || kg > best[0] || (kg === best[0] && reps > best[1])) best = [kg, reps, e1rm(kg, reps)];
      }
      if (!best) continue;
      const list = out.get(ex.name) ?? [];
      list.push({ epochDay: log.epochDay, bestKg: best[0], bestReps: best[1], e1rm: best[2] });
      out.set(ex.name, list);
    }
  }
  return out;
}

/** Heaviest set per weighted exercise; firstKg lets the screen show «было 20 кг». */
export function records(history: Map<string, ExerciseSession[]>): PersonalRecord[] {
  const out: PersonalRecord[] = [];
  history.forEach((sessions, name) => {
    const weighted = sessions.filter((s) => s.bestKg > 0);
    if (!weighted.length) return;
    let best = weighted[0];
    for (const s of weighted) if (s.bestKg > best.bestKg || (s.bestKg === best.bestKg && s.bestReps > best.bestReps)) best = s;
    out.push({ name, kg: best.bestKg, reps: best.bestReps, epochDay: best.epochDay, firstKg: weighted[0].bestKg });
  });
  return out.sort((a, b) => (b.kg - b.firstKg) - (a.kg - a.firstKg));
}

// ---------------------------------------------------------------- input and summary (ProgressReport.kt)

export interface ProgressInput {
  today: number;
  plan: WorkoutPlan | null;
  goal: Goal | null;
  targetKg: number | null;
  profileKg: number | null;
  kcalNorm: number | null;
  waterNormMl: number | null;
  logs: LogData[];
  food: Map<number, Totals>;
  water: Map<number, number>;
  weights: WeightPoint[];
  health: HealthDayRow[];
  reviewsApplied: number;
  macroNorm: Totals | null;
}

export const logDays = (inp: ProgressInput) => new Set(inp.logs.map((l) => l.epochDay));

export function earliestDay(inp: ProgressInput): number | null {
  const all: number[] = [];
  for (const l of inp.logs) all.push(l.epochDay);
  inp.food.forEach((_, d) => all.push(d));
  inp.water.forEach((_, d) => all.push(d));
  for (const w of inp.weights) all.push(w.epochDay);
  for (const h of inp.health) all.push(h.epochDay);
  if (inp.plan?.startEpochDay != null) all.push(inp.plan.startEpochDay);
  return all.length ? Math.min(...all) : null;
}

export interface PeriodSummary {
  workouts: number; tonnage: number; workoutKcal: number; avgKcal: number | null; avgWaterMl: number | null;
  avgSteps: number | null; avgSleepMin: number | null; weightChange: number | null;
}

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function summary(inp: ProgressInput, r: DayRange): PeriodSummary {
  const logs = inp.logs.filter((l) => inRange(r, l.epochDay));
  const foodKcal: number[] = [];
  inp.food.forEach((t, d) => { if (inRange(r, d) && t.kcal > 0) foodKcal.push(t.kcal); });
  const waterMl: number[] = [];
  inp.water.forEach((ml, d) => { if (inRange(r, d) && ml > 0) waterMl.push(ml); });
  const health = inp.health.filter((h) => inRange(r, h.epochDay));
  const w = inp.weights.filter((x) => inRange(r, x.epochDay)).sort((a, b) => a.epochDay - b.epochDay);
  return {
    workouts: new Set(logs.map((l) => l.epochDay)).size,
    tonnage: logs.reduce((a, l) => a + tonnage(l), 0),
    workoutKcal: logs.reduce((a, l) => a + l.kcal, 0),
    avgKcal: avg(foodKcal),
    avgWaterMl: avg(waterMl),
    avgSteps: avg(health.filter((h) => h.steps != null).map((h) => h.steps!)),
    avgSleepMin: avg(health.filter((h) => h.sleepMinutes != null).map((h) => h.sleepMinutes!)),
    weightChange: w.length >= 2 ? w[w.length - 1].kg - w[0].kg : null,
  };
}

export interface Streaks { food: number; water: number; perfectWeeks: number; bestFood: number; bestWater: number }

export function streaks(inp: ProgressInput): Streaks {
  const foodDays = new Set<number>();
  inp.food.forEach((t, d) => { if (t.kcal > 0) foodDays.add(d); });
  const norm = inp.waterNormMl ?? 2000;
  const waterDays = new Set<number>();
  inp.water.forEach((ml, d) => { if (ml >= norm) waterDays.add(d); });
  return {
    food: currentStreak(inp.today, (d) => foodDays.has(d)),
    water: currentStreak(inp.today, (d) => waterDays.has(d)),
    perfectWeeks: perfectWeeksStreak(inp.plan, logDays(inp), inp.today),
    bestFood: bestStreak(foodDays),
    bestWater: bestStreak(waterDays),
  };
}

/** Current weight: latest weigh-in, else the questionnaire. */
export function currentKg(inp: ProgressInput): number | null {
  let best: WeightPoint | null = null;
  for (const w of inp.weights) if (!best || w.epochDay > best.epochDay) best = w;
  return best?.kg ?? inp.profileKg;
}

export function startKg(inp: ProgressInput): number | null {
  let first: WeightPoint | null = null;
  for (const w of inp.weights) if (!first || w.epochDay < first.epochDay) first = w;
  return first?.kg ?? inp.profileKg;
}

// ---------------------------------------------------------------- achievements

export interface Achievement { id: string; title: string; description: string; icon: string }

export interface AchievementStats {
  workouts: number; tonnage: number; bestFoodStreak: number; bestWaterStreak: number; perfectWeeks: number; weighIns: number;
  lostKg: number; gainedKg: number; goalReached: boolean; maxSteps: number; days10k: number; hasPlan: boolean;
  reviewsApplied: number; improvedLifts: number;
}

type Check = (s: AchievementStats) => boolean;
const a = (id: string, title: string, description: string, icon: string, check: Check): [Achievement, Check] => [{ id, title, description, icon }, check];

export const ACHIEVEMENTS: [Achievement, Check][] = [
  a("plan", "Старт", "Составлен первый план тренировок", "sparkle", (s) => s.hasPlan),
  a("workout_1", "Первая тренировка", "Завершена первая тренировка", "dumbbell", (s) => s.workouts >= 1),
  a("workout_10", "Десятка", "10 тренировок", "dumbbell", (s) => s.workouts >= 10),
  a("workout_25", "Втянулся", "25 тренировок", "dumbbell", (s) => s.workouts >= 25),
  a("workout_50", "Полсотни", "50 тренировок", "trophy", (s) => s.workouts >= 50),
  a("workout_100", "Сотня", "100 тренировок", "trophy", (s) => s.workouts >= 100),
  a("week_perfect", "Идеальная неделя", "Неделя без пропущенных тренировок", "calendar", (s) => s.perfectWeeks >= 1),
  a("weeks_4", "Месяц дисциплины", "4 недели подряд без пропусков", "calendar", (s) => s.perfectWeeks >= 4),
  a("food_3", "Учёт питания", "3 дня подряд записываете еду", "food", (s) => s.bestFoodStreak >= 3),
  a("food_7", "Неделя питания", "7 дней подряд записываете еду", "food", (s) => s.bestFoodStreak >= 7),
  a("food_30", "Привычка", "30 дней подряд записываете еду", "food", (s) => s.bestFoodStreak >= 30),
  a("water_7", "Водный баланс", "7 дней подряд выпита норма воды", "drop", (s) => s.bestWaterStreak >= 7),
  a("water_30", "Гидратация", "30 дней подряд выпита норма воды", "drop", (s) => s.bestWaterStreak >= 30),
  a("weigh_1", "Точка отсчёта", "Первое взвешивание", "scale", (s) => s.weighIns >= 1),
  a("weigh_10", "Под контролем", "10 взвешиваний", "scale", (s) => s.weighIns >= 10),
  a("minus_2", "−2 кг", "Сброшено 2 кг", "flame", (s) => s.lostKg >= 2),
  a("minus_5", "−5 кг", "Сброшено 5 кг", "flame", (s) => s.lostKg >= 5),
  a("minus_10", "−10 кг", "Сброшено 10 кг", "flame", (s) => s.lostKg >= 10),
  a("plus_2", "+2 кг мышц", "Набрано 2 кг", "bolt", (s) => s.gainedKg >= 2),
  a("goal", "Цель достигнута", "Желаемый вес достигнут", "target", (s) => s.goalReached),
  a("tonnage_10", "10 тонн", "Суммарно поднято 10 000 кг", "barbell", (s) => s.tonnage >= 10_000),
  a("tonnage_100", "100 тонн", "Суммарно поднято 100 000 кг", "barbell", (s) => s.tonnage >= 100_000),
  a("steps_10k", "10 000 шагов", "День с 10 000 шагов", "steps", (s) => s.maxSteps >= 10_000),
  a("steps_week", "Ходок", "7 дней с 10 000 шагов", "steps", (s) => s.days10k >= 7),
  a("pr", "Новый рекорд", "Рабочий вес вырос хотя бы в одном упражнении", "trophy", (s) => s.improvedLifts >= 1),
  a("pr_5", "Сильнее", "Рабочий вес вырос в 5 упражнениях", "trophy", (s) => s.improvedLifts >= 5),
  a("review", "Анализ", "Применена первая недельная корректировка", "sparkle", (s) => s.reviewsApplied >= 1),
];

export function achievementStats(inp: ProgressInput): AchievementStats {
  const start = startKg(inp);
  const current = currentKg(inp);
  const delta = start != null && current != null ? current - start : 0;
  const recs = records(exerciseHistory(inp.logs));
  const st = streaks(inp);
  const t = inp.targetKg;
  const goalReached = t != null && current != null && inp.weights.length > 0 && (
    inp.goal === "LOSE_WEIGHT" || inp.goal === "RECOMP" ? current <= t + 0.2
      : inp.goal === "GAIN_MUSCLE" ? current >= t - 0.2
        : Math.abs(current - t) <= 0.3);
  return {
    workouts: logDays(inp).size,
    tonnage: inp.logs.reduce((s, l) => s + tonnage(l), 0),
    bestFoodStreak: st.bestFood,
    bestWaterStreak: st.bestWater,
    perfectWeeks: st.perfectWeeks,
    weighIns: inp.weights.length,
    lostKg: delta < 0 ? -delta : 0,
    gainedKg: delta > 0 ? delta : 0,
    goalReached,
    maxSteps: inp.health.reduce((m, h) => Math.max(m, h.steps ?? 0), 0),
    days10k: inp.health.filter((h) => (h.steps ?? 0) >= 10_000).length,
    hasPlan: inp.plan != null,
    reviewsApplied: inp.reviewsApplied,
    improvedLifts: recs.filter((r) => r.kg > r.firstKg).length,
  };
}

export const unlockedIds = (s: AchievementStats) => ACHIEVEMENTS.filter(([, check]) => check(s)).map(([x]) => x.id);

// ---------------------------------------------------------------- muscles (MuscleProgress.kt)

/** Axes of the radar chart, clockwise from the top left. */
export const AXES: Muscle[] = ["BACK", "SHOULDERS", "ABS", "ARMS", "CHEST", "LEGS"];

export interface ExerciseBest { name: string; bestKg: number; bestReps: number; sets: number; muscle: Muscle }
export interface MuscleProgress { bestByExercise: ExerciseBest[]; setsByMuscle: Map<Muscle, number> }

export function muscleProgress(logs: LogData[], today: number, muscleOf: (name: string) => Muscle, days = 30): MuscleProgress {
  const best = new Map<string, ExerciseBest>();
  const sets = new Map<Muscle, number>();
  for (const log of logs) {
    if (log.epochDay <= today - days) continue;
    for (const ex of log.exercises) {
      const done = ex.sets.filter((s) => s.done);
      if (!done.length) continue;
      const muscle = muscleOf(ex.name);
      for (const m of muscle === "FULLBODY" ? AXES : [muscle]) if (AXES.includes(m)) sets.set(m, (sets.get(m) ?? 0) + done.length);
      const kg = Math.max(...done.map((s) => kgOf(s.weightKg) ?? 0));
      const reps = Math.max(...done.map((s) => repsOf(s.reps) ?? 0));
      const old = best.get(ex.name);
      best.set(ex.name, {
        name: ex.name, bestKg: Math.max(kg, old?.bestKg ?? 0), bestReps: Math.max(reps, old?.bestReps ?? 0),
        sets: (old?.sets ?? 0) + done.length, muscle,
      });
    }
  }
  return { bestByExercise: [...best.values()].sort((x, y) => y.sets - x.sets), setsByMuscle: sets };
}

// ---------------------------------------------------------------- week balance (WeekBalance.kt)

export interface WeekBalance {
  monday: number; days: (DayBalance | null)[]; hasFood: boolean[]; gain: boolean; goal: number; norm: number; expected: number;
  canGoBack: boolean; canGoForward: boolean;
}

const avgInt = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
export const weekValues = (w: WeekBalance) => w.days.map((d, i) => (d && w.hasFood[i] ? Math.round(value(d)) : null));
export const weekEaten = (w: WeekBalance) => w.days.map((d, i) => (d && w.hasFood[i] ? Math.round(d.eaten) : null));
export const weekSpent = (w: WeekBalance) => w.days.map((d) => (d ? Math.round(spent(d)) : null));
export const weekAvg = (values: (number | null)[]) => avgInt(values.filter((v): v is number => v != null));

export function weekBalance(inp: ProgressInput, p: Profile, an: ProfileAnalysis | null, weekOffset: number, now: Date): WeekBalance {
  const today = inp.today;
  const monday = mondayOf(today) + weekOffset * 7;
  let latest: WeightPoint | null = null;
  for (const w of inp.weights) if (!latest || w.epochDay > latest.epochDay) latest = w;
  const weightKg = latest?.kg ?? p.weightKg;
  const workoutsByDay = new Map<number, AppWorkout[]>();
  for (const l of inp.logs) {
    const list = workoutsByDay.get(l.epochDay) ?? [];
    list.push({ title: "Тренировка", kcal: l.kcal, startedAt: 0, finishedAt: 0 });
    workoutsByDay.set(l.epochDay, list);
  }
  const at = (day: number, eaten: number) => forDay({ day, today, now, p, a: an, weightKg, eaten, healthDays: inp.health, workoutsByDay });
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => (monday + i > today ? null : at(monday + i, inp.food.get(monday + i)?.kcal ?? 0)));
  const ref = [...days].reverse().find((d) => d != null) ?? at(today, 0);
  const e = earliestDay(inp);
  const firstMonday = e != null ? mondayOf(e) : monday;
  return {
    monday, days,
    hasFood: [0, 1, 2, 3, 4, 5, 6].map((i) => (inp.food.get(monday + i)?.kcal ?? 0) > 0),
    gain: ref.gain, goal: ref.goal, norm: ref.norm, expected: ref.expectedSpend,
    canGoBack: monday > firstMonday, canGoForward: weekOffset < 0,
  };
}

// ---------------------------------------------------------------- the whole screen (ProgressViewModel.build)

export interface ProgressUi {
  period: Period; range: DayRange; chart: DayRange; bucket: Bucket; summary: PeriodSummary; previous: PeriodSummary | null;
  streaks: Streaks;
  weightPoints: [number, number][]; currentKg: number | null; startKg: number | null; targetKg: number | null;
  trendKgWeek: number | null; forecast: number | null;
  done: number; planned: number; tonnage: SeriesPoint[]; volumeBucket: Bucket;
  exercises: Map<string, ExerciseSession[]>; records: PersonalRecord[];
  kcal: SeriesPoint[]; kcalNorm: number | null; macros: Totals | null; macroNorm: Totals | null; water: SeriesPoint[];
  waterNormMl: number | null; foodDays: number;
  steps: SeriesPoint[]; sleepHours: SeriesPoint[]; restingHr: SeriesPoint[];
}

export function buildProgress(inp: ProgressInput, per: Period): ProgressUi {
  const early = earliestDay(inp);
  const r = range(per, inp.today, early);
  // Charts start at the first recorded day, so a new user's year view isn't an empty strip.
  const chart: DayRange = { from: Math.max(r.from, Math.min(early ?? r.from, r.to - 6)), to: r.to };
  const bucket = bucketFor(chart);
  const today = inp.today;
  const prev = previousRange(r);
  const hasPrev = per !== "ALL" && (early ?? today) <= prev.to;
  const [done, planned] = completion(inp.plan, logDays(inp), r.from, r.to, today);

  // Weekly volume for a month, daily for a week.
  const volumeBucket: Bucket = bucket === "DAY" && rangeLength(chart) > 7 ? "WEEK" : bucket;
  const tonnageDaily = new Map<number, number>();
  for (const l of inp.logs) tonnageDaily.set(l.epochDay, (tonnageDaily.get(l.epochDay) ?? 0) + tonnage(l));

  const foodIn = new Map<number, Totals>();
  inp.food.forEach((t, d) => { if (inRange(r, d) && t.kcal > 0) foodIn.set(d, t); });
  const fv = [...foodIn.values()];
  const macros: Totals | null = fv.length ? {
    kcal: Math.trunc(fv.reduce((s, t) => s + t.kcal, 0) / fv.length),
    protein: fv.reduce((s, t) => s + t.protein, 0) / fv.length,
    fat: fv.reduce((s, t) => s + t.fat, 0) / fv.length,
    carbs: fv.reduce((s, t) => s + t.carbs, 0) / fv.length,
  } : null;

  const cur = currentKg(inp);
  const trend = weeklyTrend(inp.weights, today);
  const daily = (f: (h: HealthDayRow) => number | null) => {
    const m = new Map<number, number>();
    for (const h of inp.health) { const v = f(h); if (v != null && v > 0) m.set(h.epochDay, v); }
    return m;
  };
  const kcalDaily = new Map<number, number>();
  foodIn.forEach((t, d) => kcalDaily.set(d, t.kcal));
  const waterDaily = new Map<number, number>();
  inp.water.forEach((ml, d) => { if (ml > 0) waterDaily.set(d, ml); });

  return {
    period: per, range: r, chart, bucket,
    summary: summary(inp, r),
    previous: hasPrev ? summary(inp, prev) : null,
    streaks: streaks(inp),
    weightPoints: inp.weights.filter((w) => inRange(r, w.epochDay)).sort((x, y) => x.epochDay - y.epochDay).map((w) => [w.epochDay, w.kg]),
    currentKg: cur,
    startKg: startKg(inp),
    targetKg: inp.targetKg,
    trendKgWeek: trend,
    forecast: cur != null && inp.targetKg != null ? forecast(cur, inp.targetKg, trend, today) : null,
    done, planned,
    tonnage: series(chart, tonnageDaily, volumeBucket, false),
    volumeBucket,
    exercises: exerciseHistory(inp.logs.filter((l) => inRange(r, l.epochDay))),
    records: records(exerciseHistory(inp.logs)),
    kcal: series(chart, kcalDaily, bucket),
    kcalNorm: inp.kcalNorm,
    macros,
    macroNorm: inp.macroNorm,
    water: series(chart, waterDaily, bucket),
    waterNormMl: inp.waterNormMl,
    foodDays: foodIn.size,
    steps: series(chart, daily((h) => h.steps), bucket),
    sleepHours: series(chart, daily((h) => (h.sleepMinutes != null ? h.sleepMinutes / 60 : null)), bucket),
    restingHr: series(chart, daily((h) => h.restingHr), bucket),
  };
}

// ---------------------------------------------------------------- formatting (ProgressTab.kt)

/** 1 234 / 12,5 with a «−» for negatives. */
export function dec1(v: number): string {
  const r = round1(v);
  const s = r % 1 === 0 ? int(Math.abs(r)) : Math.abs(r).toFixed(1).replace(".", ",");
  return r < 0 ? "−" + s : s;
}

export const signedUnit = (v: number, unit: string) => (v > 0 ? "+" : "") + dec1(v) + " " + unit;
export const tonnes = (kg: number) => (kg >= 1000 ? dec1(kg / 1000) + " т" : int(Math.round(kg)) + " кг");

export function hm(min: number): string {
  const m = Math.round(min);
  return m % 60 === 0 ? `${Math.floor(m / 60)} ч` : `${Math.floor(m / 60)} ч ${m % 60} мин`;
}

export function delta(now: number | null, before: number | null, unit: string): string | null {
  if (now == null || before == null) return null;
  const d = now - before;
  if (Math.abs(d) < 0.5) return "как раньше";
  return (d > 0 ? "+" : "−") + int(Math.round(Math.abs(d))) + unit;
}

export function deltaPct(now: number | null, before: number | null): string | null {
  if (now == null || before == null) return null;
  if (before <= 0) return now > 0 ? "новое" : null;
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "как раньше" : pct > 0 ? `+${pct}%` : `−${-pct}%`;
}

// ---------------------------------------------------------------- steps from the iPhone «Команды» app

const RU_MONTHS: [string, number][] = [
  ["янв", 0], ["фев", 1], ["мар", 2], ["апр", 3], ["мая", 4], ["май", 4], ["июн", 5], ["июл", 6], ["авг", 7],
  ["сен", 8], ["окт", 9], ["ноя", 10], ["дек", 11],
];
const EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A date without a year is the latest such date that isn't in the future. */
function dayFrom(y: number | null, m: number, d: number, today: number): number | null {
  if (m < 0 || m > 11 || d < 1 || d > 31) return null;
  const t = dateOf(today);
  let year = y == null ? t.getFullYear() : y < 100 ? 2000 + y : y;
  let day = epochDay(new Date(year, m, d));
  if (y == null && day > today) { year--; day = epochDay(new Date(year, m, d)); }
  return dateOf(day).getDate() === d ? day : null;
}

function findDate(line: string, today: number): { day: number; rest: string } | null {
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(line);
  if (m) { const day = dayFrom(+m[1], +m[2] - 1, +m[3], today); if (day != null) return { day, rest: line.replace(m[0], " ") }; }
  m = /(\d{1,2})[./](\d{1,2})[./](\d{2,4})/.exec(line);
  if (m) { const day = dayFrom(+m[3], +m[2] - 1, +m[1], today); if (day != null) return { day, rest: line.replace(m[0], " ") }; }
  m = /(\d{1,2})\s+([а-яё]{3,})\.?(?:\s+((?:19|20)\d{2})(?!\d))?/i.exec(line);
  if (m) {
    const w = m[2].toLowerCase();
    const month = RU_MONTHS.find(([p]) => w.startsWith(p));
    if (month) { const day = dayFrom(m[3] ? +m[3] : null, month[1], +m[1], today); if (day != null) return { day, rest: line.replace(m[0], " ") }; }
  }
  m = /([a-z]{3,})\.?\s+(\d{1,2}),?(?:\s+((?:19|20)\d{2})(?!\d))?/i.exec(line);
  if (m) {
    const month = EN_MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (month >= 0) { const day = dayFrom(m[3] ? +m[3] : null, month, +m[2], today); if (day != null) return { day, rest: line.replace(m[0], " ") }; }
  }
  return null;
}

function firstNumber(text: string): number | null {
  const t = text.replace(/\d{1,2}:\d{2}(:\d{2})?/g, " ");
  const m = /\d{1,3}(?:[ \u00A0\u202F]\d{3})+|\d+/.exec(t);
  return m ? Number(m[0].replace(/[ \u00A0\u202F]/g, "")) : null;
}

/**
 * Steps per day from text copied by a shortcut: one line per day (or per record) with a date and a number,
 * e.g. «2026-12-20 8123» or «20 дек. 2026 г., 0:00 — 8 123». Several lines of one day are added up.
 * A lone number without a date is today's steps.
 */
export function parseStepsText(text: string, today: number): { day: number; steps: number }[] {
  const lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  const sums = new Map<number, number>();
  for (const line of lines) {
    const d = findDate(line, today);
    if (!d) continue;
    const n = firstNumber(d.rest);
    if (n == null || d.day > today || d.day < today - 400) continue;
    sums.set(d.day, (sums.get(d.day) ?? 0) + n);
  }
  if (!sums.size && lines.length === 1) {
    const n = firstNumber(lines[0]);
    if (n != null) sums.set(today, n);
  }
  return [...sums.entries()]
    .filter(([, n]) => n >= 0 && n <= 150_000)
    .map(([day, n]) => ({ day, steps: Math.round(n) }))
    .sort((x, y) => x.day - y.day);
}
