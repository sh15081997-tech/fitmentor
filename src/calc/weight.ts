// Weight statistics and the periods of the weight window: domain/WeightMath.kt, WeightPeriods.kt,
// ui/weight/WeightViews.kt changeLine. Days are epoch days.
import { dateOf, epochDay } from "../dates";
import type { Profile, ProfileAnalysis, WeightRow } from "../model";
import { needsTargetWeight } from "./paces";
import { mondayOf } from "../workouts/schedule";

export interface Point { day: number; kg: number }
export type Line = [Point, Point];

export const fmt1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const round1 = (v: number) => Math.round(v * 10) / 10;
export const signedKg = (d: number) => (d > 0 ? "+" : d < 0 ? "−" : "") + fmt1(Math.abs(d));

/** Average change per week between the first and the last weigh-in (null if < 7 days apart). */
export function avgPerWeek(points: Point[]): number | null {
  const p = [...points].sort((a, b) => a.day - b.day);
  if (p.length < 2) return null;
  const days = p[p.length - 1].day - p[0].day;
  if (days < 7) return null;
  return ((p[p.length - 1].kg - p[0].kg) / days) * 7;
}

/** Plan line for the chosen pace: from the start of the term at the pace's kg/week, stopping at the target weight. */
export function planLine(p: Profile, a: ProfileAnalysis | null, points: Point[], today: number): Line | null {
  const target = p.targetWeightKg;
  const rate = a?.weeklyWeightChangeKg;
  if (target == null || rate == null || Math.abs(rate) < 0.01 || !needsTargetWeight(p)) return null;
  const sorted = [...points].sort((x, y) => x.day - y.day);
  const startDay = p.goalStartEpochDay ?? sorted[0]?.day;
  if (startDay == null) return null;
  const before = sorted.filter((x) => x.day <= startDay);
  const startKg = before[before.length - 1]?.kg ?? sorted.find((x) => x.day >= startDay)?.kg ?? p.weightKg;
  const weeksToTarget = Math.abs(target - startKg) / Math.abs(rate);
  const endDay = startDay + Math.max(1, Math.trunc(weeksToTarget * 7));
  if (today < startDay) return null;
  return [{ day: startDay, kg: startKg }, { day: endDay, kg: target }];
}

export function planAt(line: Line, day: number): number | null {
  const [a, b] = line;
  if (day < a.day) return null;
  if (day >= b.day) return b.kg;
  return a.kg + ((b.kg - a.kg) * (day - a.day)) / (b.day - a.day);
}

/** «Опережаете план на 0,8 кг» / «Отстаёте…» — positive = ahead. */
export function aheadOfPlanKg(p: Profile, line: Line, latest: Point): number | null {
  const plan = planAt(line, latest.day);
  if (plan == null || p.targetWeightKg == null) return null;
  return p.targetWeightKg < line[0].kg ? plan - latest.kg : latest.kg - plan;
}

/**
 * Suggest recalculating norms once a week: the norms are ≥ 7 days old, there is a weigh-in after
 * them that differs from the weight they were made for, and «Не сейчас» wasn't pressed this week.
 */
export function recalcDue(a: ProfileAnalysis | null, latest: Point | null, now: number, snoozeUntil: number, today: number): boolean {
  if (!a || !latest || a.manual) return false;
  if (now < snoozeUntil) return false;
  const analysisDay = epochDay(new Date(a.createdAt));
  if (today - analysisDay < 7) return false;
  if (latest.day <= analysisDay) return false;
  if (a.forWeightKg == null) return true;
  return Math.abs(latest.kg - a.forWeightKg) >= 0.3;
}

const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONTHS_SHORT_GEN = ["янв", "февр", "мар", "апр", "мая", "июн", "июл", "авг", "сент", "окт", "нояб", "дек"];
const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const MONTHS_SHORT = ["янв", "февр", "март", "апр", "май", "июнь", "июль", "авг", "сент", "окт", "нояб", "дек"];

export const dayMonth = (day: number) => { const d = dateOf(day); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`; };
export const dayMonShort = (day: number) => { const d = dateOf(day); return `${d.getDate()} ${MONTHS_SHORT_GEN[d.getMonth()]}`; };
const dayMonthYear = (day: number) => `${dayMonth(day)} ${dateOf(day).getFullYear()}`;

/** «−1,4 кг с 7 ноября · в среднем −0,7 кг в неделю» */
export function changeLine(weights: WeightRow[]): string | null {
  const s = [...weights].sort((a, b) => a.epochDay - b.epochDay);
  if (s.length < 2) return null;
  const diff = s[s.length - 1].kg - s[0].kg;
  const avg = avgPerWeek(s.map((w) => ({ day: w.epochDay, kg: w.kg })));
  return `${signedKg(diff)} кг с ${dayMonth(s[0].epochDay)}` + (avg != null ? ` · в среднем ${signedKg(round1(avg))} кг в неделю` : "");
}

// ---------------------------------------------------------------- periods of the weight window

export type WeightPeriod = "DAY" | "WEEK" | "MONTH" | "HALF_YEAR" | "YEAR";
export const PERIODS: { id: WeightPeriod; label: string }[] = [
  { id: "DAY", label: "День" }, { id: "WEEK", label: "Неделя" }, { id: "MONTH", label: "Месяц" }, { id: "HALF_YEAR", label: "6 мес." }, { id: "YEAR", label: "Год" },
];

export interface WeightView {
  period: WeightPeriod; title: string; points: Point[]; fromDay: number; toDay: number; value: number | null; valueLabel: string;
  change: number | null; monthly: boolean; axis: string[]; canPrev: boolean; canNext: boolean;
}

interface Ym { y: number; m: number } // m: 0..11
const ymPlus = (a: Ym, n: number): Ym => { const t = a.y * 12 + a.m + n; return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 }; };
const ymFirst = (a: Ym) => epochDay(new Date(a.y, a.m, 1));
const ymLast = (a: Ym) => epochDay(new Date(a.y, a.m + 1, 0));
const ymLen = (a: Ym) => new Date(a.y, a.m + 1, 0).getDate();

/** Average weight per calendar month (only months with weigh-ins), key "y-m". */
export function monthlyAverages(weights: Point[]): Map<string, number> {
  const g = new Map<string, number[]>();
  for (const w of weights) {
    const d = dateOf(w.day);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    g.set(k, [...(g.get(k) ?? []), w.kg]);
  }
  return new Map([...g].map(([k, l]) => [k, round1(l.reduce((a, b) => a + b, 0) / l.length)]));
}

/** [offset] 0 = the current period, −1 = the one before… */
export function weightView(period: WeightPeriod, offset: number, weights: Point[], today: number): WeightView {
  const first = weights.length ? Math.min(...weights.map((w) => w.day)) : null;
  const daily = (from: number, to: number) => weights.filter((w) => w.day >= from && w.day <= to).sort((a, b) => a.day - b.day);
  const changeOf = (p: Point[]) => (p.length >= 2 ? round1(p[p.length - 1].kg - p[0].kg) : null);
  const avgOf = (p: Point[]) => (p.length ? round1(p.reduce((a, w) => a + w.kg, 0) / p.length) : null);
  const canPrevFrom = (from: number) => first != null && from > first;

  if (period === "DAY") {
    const day = today + offset;
    const from = day - 6;
    const pts = daily(from, day);
    const todays = weights.find((w) => w.day === day)?.kg ?? null;
    return {
      period, title: dayMonthYear(day), points: pts, fromDay: from, toDay: day, value: todays,
      valueLabel: todays != null ? "вес за этот день" : "в этот день взвешивания не было", change: changeOf(pts), monthly: false,
      axis: [dayMonShort(from), "", dayMonShort(day)], canPrev: canPrevFrom(from), canNext: offset < 0,
    };
  }
  if (period === "WEEK") {
    const monday = mondayOf(today) + offset * 7;
    const sunday = monday + 6;
    const pts = daily(monday, sunday);
    const same = dateOf(monday).getMonth() === dateOf(sunday).getMonth();
    return {
      period, title: same ? `${dateOf(monday).getDate()}–${dayMonthYear(sunday)}` : `${dayMonShort(monday)} – ${dayMonthYear(sunday)}`,
      points: pts, fromDay: monday, toDay: sunday, value: avgOf(pts), valueLabel: "среднее за неделю", change: changeOf(pts), monthly: false,
      axis: ["пн", "вт", "ср", "чт", "пт", "сб", "вс"], canPrev: canPrevFrom(monday), canNext: offset < 0,
    };
  }
  const t = dateOf(today);
  const now: Ym = { y: t.getFullYear(), m: t.getMonth() };
  if (period === "MONTH") {
    const ym = ymPlus(now, offset);
    const pts = daily(ymFirst(ym), ymLast(ym));
    return {
      period, title: `${MONTHS[ym.m]} ${ym.y}`, points: pts, fromDay: ymFirst(ym), toDay: ymLast(ym), value: avgOf(pts), valueLabel: "среднее за месяц",
      change: changeOf(pts), monthly: false, axis: ["1", "8", "15", "22", `${ymLen(ym)}`], canPrev: canPrevFrom(ymFirst(ym)), canNext: offset < 0,
    };
  }
  const months: Ym[] = period === "YEAR"
    ? Array.from({ length: 12 }, (_, i) => ({ y: now.y + offset, m: i }))
    : [5, 4, 3, 2, 1, 0].map((i) => ymPlus(ymPlus(now, 6 * offset), -i));
  const avg = monthlyAverages(weights);
  const key = (a: Ym) => `${a.y}-${a.m}`;
  // a point in the middle of each month
  const pts = months.filter((m) => avg.has(key(m))).map((m) => ({ day: epochDay(new Date(m.y, m.m, 15)), kg: avg.get(key(m))! }));
  const lastMonth = [...months].reverse().find((m) => avg.has(key(m)));
  const f = months[0], l = months[months.length - 1];
  return {
    period, title: period === "YEAR" ? `${f.y}` : `${MONTHS[f.m]} ${f.y} – ${MONTHS[l.m]} ${l.y}`, points: pts,
    fromDay: ymFirst(f), toDay: ymLast(l), value: lastMonth ? avg.get(key(lastMonth))! : null,
    valueLabel: lastMonth ? `${MONTHS_SHORT[lastMonth.m]}: среднее за месяц` : "нет взвешиваний за этот период",
    change: changeOf(pts), monthly: true, axis: period === "YEAR" ? months.map((m) => `${m.m + 1}`) : months.map((m) => MONTHS_SHORT[m.m]),
    canPrev: canPrevFrom(ymFirst(f)), canNext: offset < 0,
  };
}

export const monthYear = (day: number) => { const d = dateOf(day); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
