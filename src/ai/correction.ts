// «Итоги недели»: the weekly plan correction (ai/PlanCorrector.kt — same texts, same safety limits).
import { minCalories, dailyCalories } from "../calc/nutrition";
import { womanRules } from "../calc/women";
import { aiCycle } from "./cycle";
import { catalogFor, safePhase } from "../workouts/safety";
import { epochDay } from "../dates";
import type { FoodRow, HealthDayRow, PlanPhase, Profile, ProfileAnalysis, WeightRow, WorkoutLogRow, WorkoutPlan, WorkoutResult } from "../model";
import { linkPhase, type Catalog } from "../workouts/catalog";
import { dayOf, phaseIndexForWeek, sanitizeWorkout, target, weekOf } from "../workouts/schedule";
import { profileText } from "./analysis";
import { AiError, ask, extractJson, type AiSettings } from "./client";
import { PLAN_SCHEMA } from "./plan";

export interface CorrectionResult {
  summary: string;
  achievements: string[];
  changes: string[];
  nutritionAdvice: string;
  dailyCalories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  phase: PlanPhase;
  // Filled in by the app:
  targetPhaseIndex: number;
  week: number;
  applied: boolean;
  oldCalories: number;
}

export const CORRECTION_SYSTEM = `Ты — персональный тренер и нутрициолог в приложении «ФитМентор». Раз в неделю ты разбираешь,
как прошла неделя пользователя, и корректируешь план на следующую неделю.

Тебе дают: анкету, текущие нормы питания, фазу плана, которую нужно скорректировать (в JSON),
журнал тренировок за 7 дней (цель и факт по каждому подходу, оценка тяжести 1–5, комментарии),
питание и воду по дням, историю веса и данные браслета.

Как корректировать тренировки (поле phase):
- Сохрани структуру: те же дни недели (dayOfWeek) и примерно ту же длительность.
- Если все подходы выполнены на верхней границе повторений и тяжесть ≤ 3 — увеличь вес (+2,5–5%) или повторы.
- Если подходы недовыполнены или тяжесть 5 — снизь нагрузку или объём.
- Если упражнение вызвало боль или дискомфорт (см. комментарии) — замени его безопасным аналогом.
- Если тренировки пропускались — упрости план, а не усложняй, и предложи как успевать.
- Поля упражнений — как в исходной фазе: name, sets, reps, weightKg, restSec, kcal, technique, notes, catalogId, muscle.
- Если заменяешь упражнение — бери его из КАТАЛОГА (названия там на английском): укажи его catalogId,
  а name напиши по-русски. Если подходящего нет — catalogId = 0.
- weekStart и weekEnd оставь как в исходной фазе.

Как корректировать питание (dailyCalories, proteinG, fatG, carbsG):
- Сравни фактический темп веса с целевым. Меняй калории не больше чем на 10% за неделю.
- Не опускай калории ниже 1200 (женщины) / 1500 (мужчины). Если всё идёт по плану — оставь нормы прежними.
- Учитывай, насколько пользователь вообще попадал в нормы.

summary — 3–5 предложений: как прошла неделя. achievements — 1–4 конкретных успеха.
changes — список конкретных изменений в плане и нормах (что было → что стало).
nutritionAdvice — 1–3 предложения о питании и воде.
Если данных мало, честно скажи об этом и внеси только осторожные изменения.
Пиши по-русски, на «вы». Отвечай строго в JSON по схеме.`;

const str = { type: "string" };
const int = { type: "integer" };
const strList = { type: "array", items: str };
const CORRECTION_PROPS = {
  summary: str, achievements: strList, changes: strList, nutritionAdvice: str,
  dailyCalories: int, proteinG: int, fatG: int, carbsG: int, phase: PLAN_SCHEMA.properties.phases.items,
};
/** Correction schema = norms + one phase (the phase object is reused from the plan schema). */
export const CORRECTION_SCHEMA = {
  type: "object", properties: CORRECTION_PROPS, required: Object.keys(CORRECTION_PROPS), additionalProperties: false,
};

const EFFORT = ["", "очень легко", "легко", "нормально", "тяжело", "очень тяжело"];
const iso = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
const kotlinNum = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** What the AI gets for one week (CorrectionPrompts.user). */
export interface WeekInput {
  profile: Profile; analysis: ProfileAnalysis | null; plan: WorkoutPlan; week: number; targetIndex: number;
  logs: WorkoutLogRow[]; plannedDays: number; food: FoodRow[]; waterByDay: Map<number, number>; weights: WeightRow[];
  health: HealthDayRow[]; comment: string; today: number;
}

export function healthText(days: HealthDayRow[]): string {
  const has = (h: HealthDayRow) => h.steps != null || h.sleepMinutes != null || h.restingHr != null || h.activeKcal != null;
  if (!days.some(has)) return "Данных с браслета нет.";
  const avg = (v: (number | null)[]) => { const x = v.filter((n): n is number => n != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
  const steps = avg(days.map((d) => d.steps)), sleep = avg(days.map((d) => d.sleepMinutes));
  const rest = avg(days.map((d) => d.restingHr)), active = avg(days.map((d) => d.activeKcal));
  const l = [`Данные браслета за ${days.length} дн. (в среднем за день с данными):`];
  if (steps != null) l.push(`- Шаги: ${Math.trunc(steps)}`);
  if (active != null) l.push(`- Активные калории: ${Math.trunc(active)} ккал`);
  if (sleep != null) l.push(`- Сон: ${Math.trunc(sleep / 60)} ч ${Math.trunc(sleep % 60)} мин`);
  if (rest != null) l.push(`- Пульс в покое: ${Math.trunc(rest)} уд/мин`);
  return l.join("\n");
}

export function correctionUser(w: WeekInput): string {
  const { profile, analysis, plan, week, targetIndex } = w;
  const t = plan.phases[targetIndex];
  const l: string[] = ["АНКЕТА", profileText(profile), "", "ТЕКУЩИЕ НОРМЫ"];
  if (analysis) {
    l.push(`${analysis.dailyCalories} ккал, белки ${analysis.proteinG} г, жиры ${analysis.fatG} г, углеводы ${analysis.carbsG} г, вода ${analysis.waterMl} мл`);
    l.push(`Целевой темп: ${analysis.weeklyWeightChangeKg} кг в неделю`);
  } else l.push("не рассчитаны");
  l.push("", "ПЛАН");
  l.push(`Сейчас неделя ${week} из ${plan.phases.reduce((m, p) => Math.max(m, p.weekEnd), 0)}. Скорректируй фазу ${targetIndex + 1} «${t.name}» (недели ${t.weekStart}–${t.weekEnd}) — она идёт на следующей неделе.`);
  l.push("Фаза в JSON:", JSON.stringify(t), "");

  l.push(`ТРЕНИРОВКИ ЗА 7 ДНЕЙ (выполнено ${w.logs.length} из ${w.plannedDays} запланированных)`);
  if (!w.logs.length) l.push("Ни одной тренировки не записано.");
  for (const log of w.logs) {
    let r: WorkoutResult | null = null;
    try { r = JSON.parse(log.json) as WorkoutResult; } catch { r = null; }
    const rating = r?.rating && r.rating >= 1 && r.rating <= 5 ? `, тяжесть: ${EFFORT[r.rating]}` : "";
    const comment = r?.comment?.trim() ? `, комментарий: «${r.comment}»` : "";
    l.push(`${iso(log.epochDay)} — ${log.title}: подходов ${log.setsDone}/${log.setsTotal}${rating}${comment}`);
    if (r) {
      const planned = plan.phases[r.phaseIndex]?.workouts[r.workoutIndex];
      r.exercises.forEach((ex, i) => {
        const p = planned?.exercises[i];
        const goal = p ? target(p) : "—";
        const fact = ex.sets.map((s) => (!s.done ? "пропущен" : `${s.reps.trim() || "?"}${s.weightKg.trim() ? `×${s.weightKg} кг` : ""}`)).join(", ");
        l.push(`  · ${ex.name}: цель ${goal}; факт: ${fact}`);
      });
    }
  }
  l.push("", "ПИТАНИЕ ПО ДНЯМ");
  for (let i = 6; i >= 0; i--) {
    const day = w.today - i;
    const rows = w.food.filter((f) => f.epochDay === day);
    const kcal = rows.reduce((a, f) => a + f.kcal, 0);
    const sum = (k: "protein" | "fat" | "carbs") => Math.round(rows.reduce((a, f) => a + f[k], 0));
    const water = w.waterByDay.get(day) ?? 0;
    l.push(kcal === 0 && water === 0 ? `${iso(day)}: нет записей`
      : `${iso(day)}: ${kcal} ккал, Б ${sum("protein")} г, Ж ${sum("fat")} г, У ${sum("carbs")} г, вода ${water} мл`);
  }
  l.push("", "ВЕС");
  if (!w.weights.length) l.push(`Взвешиваний нет. Вес в анкете: ${kotlinNum(profile.weightKg)} кг`);
  for (const x of [...w.weights].sort((a, b) => a.epochDay - b.epochDay)) l.push(`${iso(x.epochDay)}: ${x.kg} кг`);
  l.push("", "БРАСЛЕТ", healthText(w.health));
  if (w.comment.trim()) l.push("", `КОММЕНТАРИЙ ПОЛЬЗОВАТЕЛЯ К НЕДЕЛЕ: ${w.comment}`);
  return l.join("\n") + "\n";
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n) || 0)));

/** The reply → a safe correction: phase weeks unchanged, numbers clamped, calories within ±15% (CorrectionParser). */
export function parseCorrection(text: string, original: PlanPhase, analysis: ProfileAnalysis | null, profile: Profile): CorrectionResult {
  const raw = JSON.parse(extractJson(text)) as Partial<CorrectionResult>;
  const phase = raw.phase;
  if (!phase || !Array.isArray(phase.workouts) || !phase.workouts.length) throw new Error("в фазе нет тренировок");
  const oldKcal = analysis?.dailyCalories ?? dailyCalories(profile);
  const kcal = Math.max(minCalories(profile), clamp(raw.dailyCalories ?? oldKcal, Math.round(oldKcal * 0.85), Math.round(oldKcal * 1.15)));
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((x) => x.trim()) : []);
  return {
    summary: String(raw.summary ?? ""),
    achievements: list(raw.achievements),
    changes: list(raw.changes),
    nutritionAdvice: String(raw.nutritionAdvice ?? ""),
    dailyCalories: kcal,
    proteinG: clamp(raw.proteinG ?? 0, 30, 400),
    fatG: clamp(raw.fatG ?? 0, 20, 300),
    carbsG: clamp(raw.carbsG ?? 0, 0, 900),
    oldCalories: oldKcal,
    phase: { ...phase, name: original.name, weekStart: original.weekStart, weekEnd: original.weekEnd, workouts: phase.workouts.map(sanitizeWorkout) },
    targetPhaseIndex: -1, week: 0, applied: false,
  };
}

/** Which week it is now and which phase to correct (the one that runs next week). */
export function correctionTarget(plan: WorkoutPlan, today: number): { week: number; targetIndex: number } {
  const week = Math.max(1, weekOf(plan, today));
  const targetIndex = phaseIndexForWeek(plan, week + 1) ?? phaseIndexForWeek(plan, week);
  if (targetIndex == null) throw new AiError("Программа уже завершена — составьте новый план.");
  return { week, targetIndex };
}

export const plannedLast7 = (plan: WorkoutPlan, today: number) =>
  Array.from({ length: 7 }, (_, i) => today - 6 + i).filter((d) => dayOf(plan, d).workouts.length > 0).length;

export async function runCorrection(s: AiSettings, w: WeekInput, catalog: Catalog, onProgress?: (chars: number) => void): Promise<CorrectionResult> {
  const user = correctionUser(w) + "\n\nКАТАЛОГ УПРАЖНЕНИЙ (номер: название)\n" + catalog.promptList(catalogFor(w.profile, catalog));
  // Streamed from every service (as Android): no timeouts on a long answer, and «Пишет корректировку: N знаков».
  const reply = await ask(s, "CORRECTION", CORRECTION_SYSTEM + womanRules(w.profile) + aiCycle(), user, CORRECTION_SCHEMA, 32_000, [], undefined, (t) => onProgress?.(t.length));
  let r: CorrectionResult;
  try {
    r = parseCorrection(reply.text, w.plan.phases[w.targetIndex], w.analysis, w.profile);
  } catch {
    throw new AiError("Не удалось разобрать ответ ИИ. Попробуйте ещё раз.");
  }
  return { ...r, phase: safePhase(linkPhase(r.phase, catalog), w.profile, catalog), targetPhaseIndex: w.targetIndex, week: w.week };
}

/** Days since the last weekly review (or the plan start); the «Пора подвести итоги» banner shows from 7. */
export function reviewDue(plan: WorkoutPlan | null, lastReviewAt: number | null, today: number): boolean {
  if (!plan || plan.startEpochDay == null) return false;
  if (weekOf(plan, today) > plan.phases.reduce((m, p) => Math.max(m, p.weekEnd), 0)) return false;
  const since = lastReviewAt != null ? epochDay(new Date(lastReviewAt)) : plan.startEpochDay;
  return today - since >= 7;
}
