// The plan calendar, session math and the workout streak: domain/PlanSchedule.kt, WorkoutMath.kt, Streaks.kt
// and the workout part of Progress.kt. Days are epoch days (numbers), as in the Android app.
import type { ExerciseResult, PlanExercise, PlanPhase, PlanWorkout, WorkoutPlan } from "../model";

/** Where a plan workout lives: phase index + workout index inside the phase. */
export interface WorkoutRef { phaseIndex: number; workoutIndex: number; workout: PlanWorkout }
export interface ScheduledDay { day: number; week: number; workouts: WorkoutRef[] }

export const DAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const DAY_FULL = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

/** Monday = 1 … Sunday = 7 (1970-01-01 was a Thursday). */
export const weekday = (day: number) => ((((day + 3) % 7) + 7) % 7) + 1;
export const mondayOf = (day: number) => day - (weekday(day) - 1);
export const weeksForMonths = (months: number) => Math.max(4, Math.round(months * 4.345));

export const totalWeeks = (p: WorkoutPlan) => p.phases.reduce((m, ph) => Math.max(m, ph.weekEnd), 0);
export const dayKey = (day: number, phaseIndex: number, workoutIndex: number) => `${day}/${phaseIndex}/${workoutIndex}`;

/** Exercises of a workout on a given day: the day's own list if it was edited, else the phase's. */
export function exercisesFor(p: WorkoutPlan, phaseIndex: number, workoutIndex: number, day: number): PlanExercise[] {
  return p.dayOverrides?.[dayKey(day, phaseIndex, workoutIndex)] ?? p.phases[phaseIndex]?.workouts[workoutIndex]?.exercises ?? [];
}

/** 1-based plan week of [day]; 0 before the plan starts. */
export function weekOf(p: WorkoutPlan, day: number): number {
  const d = day - (p.startEpochDay ?? 0);
  return d < 0 ? 0 : Math.floor(d / 7) + 1;
}

export function phaseIndexForWeek(p: WorkoutPlan, week: number): number | null {
  if (week < 1 || week > totalWeeks(p)) return null;
  const i = p.phases.findIndex((ph) => week >= ph.weekStart && week <= ph.weekEnd);
  return i >= 0 ? i : null;
}

export const isFinished = (p: WorkoutPlan, day: number) => weekOf(p, day) > totalWeeks(p);

export function dayOf(p: WorkoutPlan, day: number): ScheduledDay {
  const week = weekOf(p, day);
  const pi = phaseIndexForWeek(p, week);
  if (pi == null) return { day, week, workouts: [] };
  const dow = weekday(day);
  const workouts: WorkoutRef[] = [];
  p.phases[pi].workouts.forEach((w, i) => {
    if (w.dayOfWeek === dow) workouts.push({ phaseIndex: pi, workoutIndex: i, workout: { ...w, exercises: exercisesFor(p, pi, i, day) } });
  });
  return { day, week, workouts };
}

/** Monday…Sunday of the calendar week containing [day]. */
export function weekDays(p: WorkoutPlan, day: number): ScheduledDay[] {
  const m = mondayOf(day);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => dayOf(p, m + i));
}

/** Next day (from [from], inclusive) that has a workout and isn't already done. */
export function nextWorkoutDay(p: WorkoutPlan, from: number, doneDays: Set<number>, horizon = 21): ScheduledDay | null {
  for (let i = 0; i < horizon; i++) {
    const d = dayOf(p, from + i);
    if (d.workouts.length && !doneDays.has(d.day)) return d;
  }
  return null;
}

/** Default weekdays for N trainings per week, spread across the week. */
export function defaultDays(perWeek: number): number[] {
  switch (Math.min(7, Math.max(1, perWeek))) {
    case 1: return [3];
    case 2: return [2, 5];
    case 3: return [1, 3, 5];
    case 4: return [1, 2, 4, 5];
    case 5: return [1, 2, 3, 5, 6];
    case 6: return [1, 2, 3, 4, 5, 6];
    default: return [1, 2, 3, 4, 5, 6, 7];
  }
}

const clamp = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || 0));
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export function sanitizeExercise(e: Partial<PlanExercise>): PlanExercise {
  return {
    name: str(e.name), sets: Math.round(clamp(e.sets, 1, 10)), reps: str(e.reps), weightKg: clamp(e.weightKg, 0, 400),
    restSec: Math.round(clamp(e.restSec, 0, 600)), kcal: Math.round(clamp(e.kcal, 0, 1000)), technique: str(e.technique), notes: str(e.notes),
    catalogId: Math.round(Number(e.catalogId) || 0), muscle: str(e.muscle),
  };
}

export function sanitizeWorkout(w: Partial<PlanWorkout>): PlanWorkout {
  return {
    dayOfWeek: Math.round(clamp(w.dayOfWeek, 1, 7)), title: str(w.title), location: str(w.location),
    durationMin: Math.round(clamp(w.durationMin, 5, 240)), kcal: Math.round(clamp(w.kcal, 0, 2000)),
    warmup: str(w.warmup), exercises: (w.exercises ?? []).map(sanitizeExercise), cooldown: str(w.cooldown),
  };
}

/**
 * Makes an AI-built plan safe to use: phases sorted and contiguous from week 1 to [weeks],
 * numbers clamped to sane ranges, missing fields filled (so the Android app can read it too).
 */
export function sanitize(plan: WorkoutPlan, weeks: number): WorkoutPlan {
  if (!plan.phases?.length) throw new Error("В плане нет ни одной фазы");
  if (weeks < 1) throw new Error("Срок меньше недели");
  const sorted = [...plan.phases].sort((a, b) => (a.weekStart ?? 0) - (b.weekStart ?? 0)).slice(0, weeks);
  const lengths = sorted.map((ph) => Math.max(1, (ph.weekEnd ?? 0) - (ph.weekStart ?? 0) + 1));
  const sum = lengths.reduce((a, b) => a + b, 0);
  // Scale phase boundaries proportionally so phases cover weeks 1..weeks with no gaps.
  let cumulative = 0;
  let prevEnd = 0;
  const phases: PlanPhase[] = sorted.map((ph, i) => {
    cumulative += lengths[i];
    const left = sorted.length - i - 1;
    const end = i === sorted.length - 1 ? weeks : Math.min(weeks - left, Math.max(prevEnd + 1, Math.round((cumulative * weeks) / sum)));
    const start = prevEnd + 1;
    prevEnd = end;
    return {
      name: str(ph.name), weekStart: start, weekEnd: end, focus: str(ph.focus), progression: str(ph.progression),
      workouts: (ph.workouts ?? []).map(sanitizeWorkout), effort: str(ph.effort),
    };
  });
  return {
    ...plan, title: str(plan.title), overview: str(plan.overview), phases,
    generalTips: (plan.generalTips ?? []).map(str), dayOverrides: plan.dayOverrides ?? {},
  };
}

// ---------------------------------------------------------------- streak (Streaks.kt, Progress.kt)

export type StreakMark = "DONE" | "MISSED" | "TODAY" | "FUTURE" | "REST";

/** Workout streak: weeks in a row with every planned workout done, plus this week so far. */
export interface WorkoutStreak { weeks: number; doneThisWeek: number; plannedThisWeek: number; lastWeeks: StreakMark[] }

/** Planned workout days in from..to up to [today]. */
export function plannedDays(plan: WorkoutPlan | null, from: number, to: number, today: number): number {
  if (!plan) return 0;
  let n = 0;
  for (let d = from; d <= Math.min(to, today); d++) if (dayOf(plan, d).workouts.length) n++;
  return n;
}

/** [done, planned] for the range; done = distinct workout days, capped at planned when a plan exists. */
export function completion(plan: WorkoutPlan | null, logDays: Set<number>, from: number, to: number, today: number): [number, number] {
  const planned = plannedDays(plan, from, to, today);
  let done = 0;
  logDays.forEach((d) => { if (d >= from && d <= to && d <= today) done++; });
  return [planned > 0 ? Math.min(done, planned) : done, planned];
}

/** Full weeks in a row (ending last week) where every planned workout was done (or ≥1 workout without a plan). */
export function perfectWeeksStreak(plan: WorkoutPlan | null, logDays: Set<number>, today: number): number {
  let monday = mondayOf(today) - 7;
  let n = 0;
  for (let i = 0; i < 104; i++) {
    const [done, planned] = completion(plan, logDays, monday, monday + 6, monday + 6);
    if (!(planned > 0 ? done >= planned : done > 0)) return n;
    n++;
    monday -= 7;
  }
  return n;
}

/** [lastWeeks]: the 8 finished weeks before this one, oldest first (REST = nothing was planned). */
export function workoutStreak(plan: WorkoutPlan | null, logDays: Set<number>, today: number): WorkoutStreak {
  const monday = mondayOf(today);
  const [done, planned] = completion(plan, logDays, monday, monday + 6, monday + 6);
  const lastWeeks: StreakMark[] = [8, 7, 6, 5, 4, 3, 2, 1].map((back) => {
    const m = monday - back * 7;
    const [d, p] = completion(plan, logDays, m, m + 6, m + 6);
    if (p === 0 && d === 0) return "REST";
    return (p > 0 && d >= p) || (p === 0 && d > 0) ? "DONE" : "MISSED";
  });
  return { weeks: perfectWeeksStreak(plan, logDays, today), doneThisWeek: done, plannedThisWeek: planned, lastWeeks };
}

// ---------------------------------------------------------------- session math (WorkoutMath.kt)

/** The workout being done now (data/model ActiveWorkout); kept on the device only. Steps: 0 = warm-up, 1..n = exercises, n + 1 = cool-down. */
export interface ActiveWorkout {
  phaseIndex: number; workoutIndex: number; week: number; epochDay: number; startedAt: number; exercises: ExerciseResult[]; step: number;
}

/** [done sets, total sets] of a session. */
export function setCounts(a: ActiveWorkout): [number, number] {
  let done = 0, total = 0;
  for (const e of a.exercises) for (const s of e.sets) { total++; if (s.done) done++; }
  return [done, total];
}

/** Planned calories scaled by the share of completed sets in each exercise. */
export function burnedKcal(w: PlanWorkout | null | undefined, a: ActiveWorkout): number {
  if (!w) return 0;
  const exerciseKcal = w.exercises.reduce((s, e) => s + e.kcal, 0);
  let burned = 0;
  a.exercises.forEach((ex, i) => {
    const planned = w.exercises[i];
    if (planned && ex.sets.length) burned += (planned.kcal * ex.sets.filter((s) => s.done).length) / ex.sets.length;
  });
  // Warm-up / cool-down share of the workout total, counted if anything was done.
  if (setCounts(a)[0] > 0) burned += Math.max(0, w.kcal - exerciseKcal);
  return Math.round(burned);
}

export function formatWeight(kg: number): string {
  if (!(kg > 0)) return "";
  if (kg % 1 === 0) return String(Math.trunc(kg));
  return kg.toFixed(1).replace(/0+$/, "").replace(/\.$/, "");
}

export function clock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${Math.floor(s / 60)}:${ss}`;
}

/** "4 × 8–10 · 20 кг · отдых 1:30" */
export function target(e: PlanExercise): string {
  let t = `${e.sets} × ${e.reps}`;
  if (e.weightKg > 0) t += ` · ${formatWeight(e.weightKg).replace(".", ",")} кг`;
  if (e.restSec > 0) t += ` · отдых ${clock(e.restSec)}`;
  return t;
}

/** What one set asks for, read from the plan's text ("10", "8–12", "30 сек", "2 мин", "1 км"). */
export interface SetTarget { seconds: number; reps: number; suffix: string }
export const isTimed = (t: SetTarget) => t.seconds > 0;
export const isCounted = (t: SetTarget) => t.reps > 0;

const TIMED = /(\d+)(?:\s*[–—-]\s*(\d+))?\s*(секунд|сек|мин|с(?![а-яё]))/i;
const COUNT = /^\s*(\d+)(?:\s*[–—-]\s*(\d+))?\s*(.*)$/;
const DISTANCE = /\d\s*(км|метр|м(?![а-яё]))/i;

/** Ranges take the upper number: did fewer — press «−». */
export function setTarget(text: string): SetTarget {
  const t = text.trim();
  const none = { seconds: 0, reps: 0, suffix: "" };
  if (DISTANCE.test(t)) return none;
  const m = TIMED.exec(t);
  if (m) {
    const n = Number(m[2] || m[1]);
    return { ...none, seconds: m[3].toLowerCase().startsWith("мин") ? n * 60 : n };
  }
  const c = COUNT.exec(t);
  if (c) {
    const n = Number(c[2] || c[1]);
    if (n >= 1 && n <= 500) return { ...none, reps: n, suffix: c[3].trim() };
  }
  return none;
}

/** Minutes of a warm-up / cool-down ("5 минут: марш на месте, …"); 5 when not said. */
export function minutesIn(text: string): number {
  const m = /(\d+)(?:\s*[–—-]\s*(\d+))?\s*мин/.exec(text);
  if (!m) return 5;
  return Math.min(30, Math.max(1, Number(m[2] || m[1])));
}

/** Separate moves of a warm-up text: what follows «:», split by commas; empty when it can't be split. */
export function movesIn(text: string): string[] {
  const colon = text.indexOf(":");
  const body = (colon >= 0 ? text.slice(colon + 1) : text).trim().replace(/\.+$/, "");
  const parts = body.split(/[,;]|\.\s+/).map((x) => x.trim().replace(/\.+$/, "")).filter((x) => x.length >= 3 && x.length <= 60);
  return parts.length >= 2 ? parts.slice(0, 8).map((x) => x.charAt(0).toUpperCase() + x.slice(1)) : [];
}

/** «повтор», «повтора», «повторов». */
export function repsWord(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "повтор";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "повтора";
  return "повторов";
}
