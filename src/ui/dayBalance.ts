// The day's energy balance for the gauge (shared by «Главная» and «Питание»).
import { forDay, type DayBalance } from "../calc/balance";
import type { AppWorkout } from "../calc/energy";
import { baseAnalysis } from "../calc/nutrition";
import { epochDay } from "../dates";
import { analysisOf, currentWeight, eatenFor, profileOf, type State } from "../store";

export function workoutsByDay(s: State): Map<number, AppWorkout[]> {
  const m = new Map<number, AppWorkout[]>();
  for (const l of s.data.workoutLogs) {
    const list = m.get(l.epochDay) ?? [];
    list.push({ title: l.title, kcal: l.kcal, startedAt: l.startedAt, finishedAt: l.finishedAt });
    m.set(l.epochDay, list);
  }
  return m;
}

export function balanceOf(s: State, day: number, now = new Date()): DayBalance | null {
  const p = profileOf(s);
  if (!p) return null;
  const a = analysisOf(s) ?? baseAnalysis(p);
  return forDay({
    day, today: epochDay(now), now, p, a, weightKg: currentWeight(s, p), eaten: eatenFor(s, day).kcal,
    healthDays: s.data.healthDays, workoutsByDay: workoutsByDay(s),
  });
}
