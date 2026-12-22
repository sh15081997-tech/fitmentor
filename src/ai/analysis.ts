// Port of ai/Prompts.kt (analysis) and ai/ProfileAnalyzer.kt.
import { localAnalysis } from "../calc/forecast";
import { dateOf } from "../dates";
import { bmr, minCalories, tdee } from "../calc/nutrition";
import * as Paces from "../calc/paces";
import { extra, fields, isPregnant, stateLabel, womanRules, womanState, formulaWeight } from "../calc/women";
import type { Pace, PaceOption, Profile, ProfileAnalysis } from "../model";
import {
  ACTIVITY, ALCOHOL, CHANGE_WISH, CRAVING_TIME, DIET_TYPE, EQUIPMENT, experienceFor, ALL_ZONES, FITNESS_LEVEL, FOOD_HABIT, GOALS, LOCATION,
  MUSCLES, OBSTACLE, OVEREATING, SEX, SLEEP_QUALITY, SNACK_TRIGGER, TRAINING_TIME, WORK_TYPE, hintOf, labelOf, type Opt,
} from "../options";
import { AiError, ask, extractJson, type AiSettings } from "./client";

export const ANALYSIS_SYSTEM = `Ты — опытный персональный тренер и спортивный нутрициолог в приложении «ФитМентор».
Пользователь заполнил подробную анкету. Изучи её целиком и рассчитай персональные дневные нормы
питания и воды под его цель и срок, а затем дай короткий разбор.

Правила:
- Учитывай пол, возраст, рост, вес, активность, сон, стресс, вредные привычки, травмы, болезни и лекарства.
- Расчёт по формулам дан как ориентир: скорректируй его, если анкета это оправдывает, но без крайностей.
- Безопасность: дефицит не больше 25% от расхода, темп похудения не больше 1% веса в неделю,
  калорийность не ниже 1200 ккал для женщин и 1500 ккал для мужчин.
- Если цель нереальна за выбранный срок, честно скажи об этом в summary и предложи реальный темп.
- Если цель — похудеть, рельеф или набрать мышцы (есть желаемый вес), предложи ТРИ темпа в paces:
  FAST (быстрое), MEDIUM (среднее), COMFORT (комфортное). Для каждого: dailyCalories, proteinG, fatG,
  carbsG, kgPerWeek (отрицательное — снижение веса) и weeks — сколько недель займёт путь до желаемого веса.
  Похудение не быстрее 1% веса в неделю. Для остальных целей paces — пустой список.
- termVerdict — оценка срока, который выбрал пользователь: REALISTIC (реальный),
  HARD (жёсткий, но безопасный) или DANGEROUS (опасен для здоровья); termComment — 1–2 предложения
  почему; realisticWeeks — реальный безопасный срок в неделях. Для целей без желаемого веса
  termVerdict = REALISTIC, а realisticWeeks = выбранный срок.
- recommendedPace — какой темп ты советуешь этому человеку (FAST, MEDIUM или COMFORT).
- dailyCalories, proteinG, fatG, carbsG — нормы для рекомендованного темпа (или единственная норма).
- Если есть «личная цель» (например, рабочий вес в упражнении), учти её в советах.
- Если указаны травмы, болезни или лекарства, добавь в warnings конкретные предостережения
  и совет обсудить нагрузки с врачом. Не ставь диагнозов.
- summary — 3–5 предложений простым языком, обращение на «вы».
- recommendations — 4–7 коротких практичных советов (питание, сон, вода, активность).
- warnings — пустой список, если предостерегать не о чем.
- Пиши только по-русски.`;

const PACE_ENUM = { type: "string", enum: ["FAST", "MEDIUM", "COMFORT"] };
export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" }, bmi: { type: "number" }, dailyCalories: { type: "integer" }, proteinG: { type: "integer" },
    fatG: { type: "integer" }, carbsG: { type: "integer" }, waterMl: { type: "integer" }, weeklyWeightChangeKg: { type: "number" },
    recommendations: { type: "array", items: { type: "string" } }, warnings: { type: "array", items: { type: "string" } },
    paces: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pace: PACE_ENUM, dailyCalories: { type: "integer" }, proteinG: { type: "integer" }, fatG: { type: "integer" },
          carbsG: { type: "integer" }, kgPerWeek: { type: "number" }, weeks: { type: "integer" },
        },
        required: ["pace", "dailyCalories", "proteinG", "fatG", "carbsG", "kgPerWeek", "weeks"],
        additionalProperties: false,
      },
    },
    recommendedPace: PACE_ENUM,
    termVerdict: { type: "string", enum: ["REALISTIC", "HARD", "DANGEROUS"] },
    termComment: { type: "string" },
    realisticWeeks: { type: "integer" },
  },
  required: ["summary", "bmi", "dailyCalories", "proteinG", "fatG", "carbsG", "waterMl", "weeklyWeightChangeKg", "recommendations",
    "warnings", "paces", "recommendedPace", "termVerdict", "termComment", "realisticWeeks"],
  additionalProperties: false,
};

const fmt = (d: number) => (d % 1 === 0 ? String(d) : d.toFixed(1));
const labels = (opts: Opt[], ids: string[]) => ids.map((i) => labelOf(opts, i)).filter(Boolean);
const lower = (opts: Opt[], ids: string[]) => labels(opts, ids).map((s) => s.toLowerCase()).join(", ");

export function goalDate(p: Profile, today = new Date()): Date {
  const start = p.goalStartEpochDay != null ? dateOf(p.goalStartEpochDay) : today;
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  d.setDate(d.getDate() + Paces.weeksOf(p) * 7);
  return d;
}

export const longRuDate = (d: Date) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s*г\.$/, "");

/** Human-readable questionnaire, as Prompts.profileText. */
export function profileText(p: Profile): string {
  const out: string[] = [];
  const line = (label: string, v: string | null | undefined) => { if (v && v.trim()) out.push(`- ${label}: ${v}`); };
  line("Имя", p.name);
  line("Пол", labelOf(SEX, p.sex));
  const state = womanState(p);
  if (state !== "NONE") line("Особое состояние", stateLabel(p));
  if (state === "PREGNANT") line("Вес до беременности", fields(p).prePregnancyKg != null ? `${fmt(fields(p).prePregnancyKg!)} кг` : null);
  if (state === "BREASTFEEDING") line("Кормление", fields(p).feeding === "MIXED" ? "грудью и прикорм или смесь" : "только грудью");
  if (state === "BREASTFEEDING" || state === "POSTPARTUM") line("Роды", fields(p).cesarean == null ? null : fields(p).cesarean ? "кесарево сечение" : "естественные");
  line("Возраст", `${p.age} лет`);
  line("Рост", `${p.heightCm} см`);
  line("Вес", `${fmt(p.weightKg)} кг`);
  line("Обхват талии", p.waistCm != null ? `${fmt(p.waistCm)} см` : null);
  line("Работа", labelOf(WORK_TYPE, p.workType));
  line("Активность", `${labelOf(ACTIVITY, p.activity)} (${hintOf(ACTIVITY, p.activity)})`);
  line("Шагов в день", p.dailySteps != null ? String(p.dailySteps) : null);
  line("Сон", `${fmt(p.sleepHours)} ч, качество: ${labelOf(SLEEP_QUALITY, p.sleepQuality)}`);
  line("Стресс", `${p.stressLevel} из 5`);
  line("Курение", p.smoking ? "да" : "нет");
  line("Алкоголь", labelOf(ALCOHOL, p.alcohol));
  line("Травмы", p.injuries.trim() || "нет");
  line("Болезни", p.diseases.trim() || "нет");
  line("Лекарства", p.medications.trim() || "нет");
  line("Уровень подготовки", labelOf(FITNESS_LEVEL, p.fitnessLevel));
  line("Опыт тренировок", labelOf(experienceFor(p.sex), p.experience));
  line("Чем занимается сейчас", p.currentSports);
  line("Отжимания за подход", p.pushUps != null ? String(p.pushUps) : null);
  line("Подтягивания за подход", p.pullUps != null ? String(p.pullUps) : null);
  line("Готов тренироваться", `${p.trainingDaysPerWeek} раз в неделю по ${p.sessionMinutes} мин, ${labelOf(TRAINING_TIME, p.trainingTime).toLowerCase()}`);
  line("Где тренируется", labels(LOCATION, p.locations).join(", "));
  line("Целевые мышцы (сделать упор)", lower(p.sex === "FEMALE" ? ALL_ZONES : MUSCLES, p.focusMuscles));
  line("Инвентарь", [...labels(EQUIPMENT, p.equipment), ...(p.otherEquipment.trim() ? [p.otherEquipment.trim()] : [])].join(", ") || "нет");
  line("Приёмов пищи в день", String(p.mealsPerDay));
  line("Тип питания", labelOf(DIET_TYPE, p.dietType));
  line("Аллергии и непереносимость", p.allergies.trim() || "нет");
  line("Не ест", p.dislikedFoods.trim() || "—");
  line("Цель", `${labelOf(GOALS, p.goal)} (${hintOf(GOALS, p.goal)})`);
  line("Желаемый вес", p.targetWeightKg != null ? `${fmt(p.targetWeightKg)} кг` : null);
  line("Срок", `${Paces.weeksOf(p)} нед. (до ${longRuDate(goalDate(p))})`);
  line("Пожелания к цели", p.goalNotes);
  line("Темп (ползунок)", p.paceKgPerWeek != null && Paces.needsTargetWeight(p) ? `${fmt(p.paceKgPerWeek)} кг в неделю` : null);
  line("Калории тренировок", p.addWorkoutKcal ? "добавляются к дневной норме в день тренировки"
    : p.moreOnTrainingDays ? "в дни тренировок норма больше, в остальные меньше (за неделю столько же)" : "норма одинаковая каждый день");
  line("Что мешало раньше", lower(OBSTACLE, p.obstacles));
  line("Когда сильнее тянет поесть", p.cravingTime ? labelOf(CRAVING_TIME, p.cravingTime).toLowerCase() : null);
  line("Из-за чего перекусывает", lower(SNACK_TRIGGER, p.snackTriggers));
  line("Как часто переедает", p.overeating ? labelOf(OVEREATING, p.overeating).toLowerCase() : null);
  line("Пищевые привычки", lower(FOOD_HABIT, p.foodHabits));
  line("Хочет изменить в первую очередь", lower(CHANGE_WISH, p.changeWishes));
  const g = p.personalGoal;
  if (g) line("Личная цель", g.title + (g.exercise?.trim() ? ` (упражнение: ${g.exercise})` : "") + (g.start != null ? `, сейчас ≈ ${fmt(g.start)} ${g.unit ?? ""}` : ""));
  return out.join("\n");
}

export function analysisUser(p: Profile): string {
  const local = localAnalysis(p);
  const lines = [
    "АНКЕТА", profileText(p), "",
    "РАСЧЁТ ПО ФОРМУЛАМ (ориентир)",
    `Базовый обмен (Миффлин — Сан-Жеор): ${Math.trunc(bmr(p.sex, formulaWeight(p), p.heightCm, p.age))} ккал`,
    ...(extra(p).kcal > 0 ? [`Прибавка на беременность или кормление (уже в расходе): ${extra(p).kcal} ккал`] : []),
    `Расход с учётом активности: ${Math.trunc(tdee(p))} ккал`,
    `Калории под цель: ${local.dailyCalories} ккал`,
    `Белки ${local.proteinG} г, жиры ${local.fatG} г, углеводы ${local.carbsG} г`,
    `Вода: ${local.waterMl} мл`,
    `ИМТ: ${local.bmi}`,
  ];
  if (local.paces.length) {
    lines.push("Темпы по формулам (ориентир, похудение ≤1% веса в неделю):");
    for (const o of local.paces) lines.push(`- ${o.pace}: ${o.dailyCalories} ккал, Б ${o.proteinG} Ж ${o.fatG} У ${o.carbsG}, ${o.kgPerWeek} кг/нед, ${o.weeks} нед.`);
    lines.push(`Срок пользователя по правилам приложения: ${Paces.verdictLabel(local.termVerdict)}`);
    if (p.paceKgPerWeek != null) {
      const o = Paces.custom(p, p.paceKgPerWeek);
      lines.push("", `ТЕМП, ВЫБРАННЫЙ ПОЛЬЗОВАТЕЛЕМ НА ПОЛЗУНКЕ: ${o.kgPerWeek} кг/нед → ${o.dailyCalories} ккал в день по формуле, ${o.weeks} нед. до цели.`);
      lines.push("Возьми эти калории за основу dailyCalories. Белок рассчитай сам — так, чтобы сохранить мышцы при этом темпе; жиры — по своему расчёту.");
    }
  }
  return lines.join("\n") + "\n";
}

const inR = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const int = (v: unknown) => (typeof v === "number" ? Math.round(v) : NaN);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

/** AnalysisParser.parse: out-of-range numbers fall back to the formula; the app's DANGEROUS can't be softened. */
export function parseAnalysis(text: string, local: ProfileAnalysis, profile: Profile, keepPace?: Pace | null): ProfileAnalysis {
  const ai = JSON.parse(extractJson(text));
  const recommended = ["FAST", "MEDIUM", "COMFORT"].includes(ai.recommendedPace) ? (ai.recommendedPace as Pace) : null;
  const minKcal = minCalories(profile);
  let a: ProfileAnalysis = {
    ...local,
    summary: typeof ai.summary === "string" ? ai.summary : "",
    recommendations: strs(ai.recommendations),
    warnings: strs(ai.warnings),
    termComment: typeof ai.termComment === "string" ? ai.termComment : "",
    bmi: local.bmi,
    dailyCalories: inR(int(ai.dailyCalories), minKcal, 6000) ? int(ai.dailyCalories) : local.dailyCalories,
    proteinG: inR(int(ai.proteinG), 30, 400) ? int(ai.proteinG) : local.proteinG,
    fatG: inR(int(ai.fatG), 20, 300) ? int(ai.fatG) : local.fatG,
    carbsG: inR(int(ai.carbsG), 0, 900) ? int(ai.carbsG) : local.carbsG,
    waterMl: inR(int(ai.waterMl), 1000, 6000) ? int(ai.waterMl) : local.waterMl,
    weeklyWeightChangeKg: inR(ai.weeklyWeightChangeKg, -1.5, 1.0) ? ai.weeklyWeightChangeKg : local.weeklyWeightChangeKg,
    byAi: true, womanKcal: extra(profile).kcal, womanWater: extra(profile).waterMl, womanProtein: extra(profile).proteinG, pace: null, manual: false, forWeightKg: profile.weightKg,
  };
  if (isPregnant(profile)) {
    // The AI may not take food away from a pregnant woman, nor add much.
    if (a.dailyCalories > local.dailyCalories * 1.15) a = { ...a, dailyCalories: local.dailyCalories, proteinG: local.proteinG, fatG: local.fatG, carbsG: local.carbsG };
    a = { ...a, weeklyWeightChangeKg: 0, waterMl: Math.max(a.waterMl, local.waterMl) };
  }
  const appVerdict = Paces.verdict(profile);
  const verdict = appVerdict === Paces.DANGEROUS ? Paces.DANGEROUS
    : [Paces.REALISTIC, Paces.HARD, Paces.DANGEROUS].includes(ai.termVerdict) ? ai.termVerdict : appVerdict;
  const aiPaces: PaceOption[] = (Array.isArray(ai.paces) ? ai.paces : [])
    .filter((o: any) => ["FAST", "MEDIUM", "COMFORT"].includes(o?.pace))
    .map((o: any) => ({ pace: o.pace, dailyCalories: int(o.dailyCalories) || 0, proteinG: int(o.proteinG) || 0, fatG: int(o.fatG) || 0,
      carbsG: int(o.carbsG) || 0, kgPerWeek: Number(o.kgPerWeek) || 0, weeks: int(o.weeks) || 0 }));
  const paces = Paces.complete(profile, aiPaces);
  a = { ...a, paces, termVerdict: verdict, realisticWeeks: inR(int(ai.realisticWeeks), 1, 104) ? int(ai.realisticWeeks) : Paces.realisticWeeks(profile) };
  const rate = profile.paceKgPerWeek;
  if (rate != null && paces.length) return Paces.applyRate(a, profile, rate);
  const chosen = paces.find((o) => o.pace === (keepPace ?? recommended ?? "MEDIUM"));
  return chosen ? Paces.apply(a, chosen) : a;
}

/** ProfileAnalyzer.analyzeWithAi without saving. */
export async function analyzeWithAi(s: AiSettings, profile: Profile, keepPace?: Pace | null): Promise<ProfileAnalysis> {
  const local = localAnalysis(profile, keepPace);
  const reply = await ask(s, "ANALYSIS", ANALYSIS_SYSTEM + womanRules(profile), analysisUser(profile), ANALYSIS_SCHEMA);
  try {
    return { ...parseAnalysis(reply.text, local, profile, keepPace), createdAt: Date.now() };
  } catch {
    throw new AiError("Не удалось разобрать ответ ИИ. Попробуйте ещё раз.");
  }
}
