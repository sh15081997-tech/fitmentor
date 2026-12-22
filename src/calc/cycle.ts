// The menstrual cycle: marked days → averages, today's phase and the next start. Kept in prefs (on this device and in the backup).
import { epochDay } from "../dates";
import type { PlanExercise } from "../model";

export interface CycleData {
  /** Marked period days (epoch days). */
  days: number[];
  /** The user allowed to tell the AI about it. */
  share?: boolean;
  /** The card on «Главная» is hidden. */
  hidden?: boolean;
  /** Day → 1 when the lighter workout was chosen for it. */
  light?: number[];
}
export function parseCycle(json: string | undefined): CycleData {
  try {
    const d = JSON.parse(json ?? "{}") as Partial<CycleData>;
    return { ...d, days: Array.isArray(d.days) ? d.days.filter(Number.isFinite) : [] };
  } catch { return { days: [] }; }
}

export interface Period { start: number; length: number }
/** Marked days → periods; one or two unmarked days in between still belong to the same one. */
export function periods(days: number[]): Period[] {
  const out: Period[] = [];
  for (const d of [...new Set(days)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && d - (last.start + last.length - 1) <= 3) last.length = d - last.start + 1;
    else out.push({ start: d, length: 1 });
  }
  return out;
}

export interface CycleStats { cycle: number; period: number; /** Averages of the user, not the usual 28 and 5 days. */ own: boolean; last: Period | null }
export function stats(days: number[], today = epochDay()): CycleStats {
  const all = periods(days.filter((d) => d <= today));
  const gaps = all.slice(1).map((p, i) => p.start - all[i].start).filter((g) => g >= 18 && g <= 45).slice(-6);
  const last = all[all.length - 1] ?? null;
  const ended = all.filter((p) => today - (p.start + p.length - 1) > 1 && p.length >= 2).slice(-6);
  const avg = (l: number[], def: number) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : def);
  return { cycle: avg(gaps, 28), period: Math.min(10, avg(ended.map((p) => p.length), 5)), own: gaps.length > 0, last };
}

export type Phase = "PERIOD" | "AFTER" | "MIDDLE" | "BEFORE" | "LATE";
export interface CycleNow { day: number; phase: Phase; nextStart: number; inDays: number; stats: CycleStats }
/** Null until a period is marked, or when the last one was too long ago to say anything. */
export function cycleNow(days: number[], today = epochDay()): CycleNow | null {
  const st = stats(days, today);
  if (!st.last) return null;
  const day = today - st.last.start + 1;
  if (day > 90) return null;
  const nextStart = st.last.start + st.cycle;
  const inDays = nextStart - today;
  const mid = st.cycle - 13;
  const phase: Phase = days.includes(today) ? "PERIOD" : inDays < 0 ? "LATE" : day <= st.last.length ? "PERIOD"
    : Math.abs(day - mid) <= 2 ? "MIDDLE" : day < mid ? "AFTER" : "BEFORE";
  return { day, phase, nextStart, inDays, stats: st };
}
/** Expected days for the calendar: the next three periods. */
export function predicted(days: number[], today = epochDay()): Set<number> {
  const n = cycleNow(days, today), out = new Set<number>();
  if (!n) return out;
  for (let k = 0; k < 3; k++) for (let i = 0; i < n.stats.period; i++) { const d = n.nextStart + k * n.stats.cycle + i; if (d >= today) out.add(d); }
  return out;
}

export const PHASE_NAME: Record<Phase, string> = {
  PERIOD: "Месячные", AFTER: "После месячных", MIDDLE: "Середина цикла", BEFORE: "Вторая половина цикла", LATE: "Месячные позже, чем ожидалось",
};
export const PHASE_TIP: Record<Phase, string> = {
  PERIOD: "Тренироваться можно, если чувствуете себя хорошо. Если болит живот или мало сил, выберите лёгкий вариант или отдых.",
  AFTER: "Многие в эти дни чувствуют прилив сил — удобно добавить повтор или немного веса.",
  MIDDLE: "Хорошее время для обычной нагрузки. Уделите внимание разминке.",
  BEFORE: "Аппетит и усталость могут расти, а вода в теле — прибавлять до 1–2 кг на весах. Это не жир.",
  LATE: "Так бывает из-за стресса, недосыпа или нехватки еды. Если есть вероятность беременности, сделайте тест; если задержки повторяются, покажитесь врачу.",
};

/** The lighter version of a workout: a set less and 20 % less weight. */
export const lighter = (list: PlanExercise[]): PlanExercise[] =>
  list.map((e) => ({ ...e, sets: Math.max(1, e.sets > 2 ? e.sets - 1 : e.sets), weightKg: e.weightKg > 0 ? Math.max(1, Math.round(e.weightKg * 0.8 * 2) / 2) : 0 }));

/** For the AI, only when the user allowed it. */
export function cycleForAi(json: string | undefined, today = epochDay()): string {
  const c = parseCycle(json);
  const n = c.share ? cycleNow(c.days, today) : null;
  if (!n) return "";
  return `\nЦикл пользователя: день ${n.day}, ${PHASE_NAME[n.phase].toLowerCase()}, обычная длина ${n.stats.cycle} дн. Учитывай самочувствие: в первые дни месячных предлагай лёгкий вариант; ` +
    "перед месячными вес может вырасти на 1–2 кг из-за воды — не принимай это за набор жира. Диагнозов не ставь.";
}
