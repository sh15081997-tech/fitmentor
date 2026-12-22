// The workout plan from the AI: ai/PlanPrompts.kt (same texts) and ai/PlanGenerator.kt.
import { LOCATION, labelOf } from "../options";
import type { Profile, ProfileAnalysis, WorkoutPlan } from "../model";
import { womanRules } from "../calc/women";
import { linkPlan, type Catalog } from "../workouts/catalog";
import { catalogFor, safePlan } from "../workouts/safety";
import { DAY_FULL, sanitize } from "../workouts/schedule";
import { profileText } from "./analysis";
import { AiError, ask, extractJson, type AiSettings } from "./client";

export const PLAN_SYSTEM = `Ты — опытный персональный тренер в приложении «ФитМентор». Составь программу тренировок
на весь срок цели пользователя.

Структура программы:
- Раздели срок на фазы (мезоциклы) по 3–8 недель. Для 1 месяца — 1–2 фазы, для 3 месяцев — 2–3,
  для 6 месяцев — 3–5, для года — 5–8. Фазы идут подряд без пропусков: первая начинается с недели 1,
  последняя заканчивается последней неделей срока.
- Для каждой фазы дай подробную тренировочную неделю: по одной тренировке на каждый указанный
  тренировочный день (dayOfWeek: 1 — понедельник … 7 — воскресенье). Эта неделя повторяется всю фазу.
- progression — конкретное правило, как усложнять от недели к неделе внутри фазы
- effort — усилие фазы по шкале 1–10 (RPE): например "6" для старта, "7–8" для нагрузки, "9–10" для пика, "4–5" для разгрузки
- если у пользователя указаны целевые мышцы, делай на них упор (больше упражнений и подходов), но не забывай остальное тело
  (например: «каждую неделю +1 повтор; когда делаете верх диапазона во всех подходах — +2,5 кг»).
  Упомяни разгрузочную неделю, если она нужна.

Каждая тренировка:
- location — одно из: «Дома», «В зале», «На улице» — только из мест, доступных пользователю.
- Только упражнения, выполнимые с его инвентарём в этом месте. В зале доступны стандартные тренажёры.
- warmup и cooldown — конкретно, 1–2 предложения.
- Длительность — примерно как указал пользователь.
- kcal тренировки и каждого упражнения — оценка по MET с учётом веса пользователя.

Каждое упражнение:
- name — понятное русское название.
- reps — строка: «12», «8–10», «30 сек», «1 км», «на каждую ногу 10».
- weightKg — рабочий вес для начала фазы с учётом уровня; 0 — если вес тела или без отягощения.
- restSec — отдых между подходами в секундах.
- technique — 1–2 предложения о технике и типичной ошибке.
- notes — коротко: на что обратить внимание, замена при дискомфорте (можно пустую строку).
- catalogId — номер упражнения из КАТАЛОГА (он в сообщении пользователя; названия там на английском,
  в скобках — снаряд). Выбирай упражнения из каталога: у них в приложении есть фото техники.
  name всегда пиши по-русски — понятный перевод выбранного упражнения. Если подходящего нет — catalogId = 0.
- muscle — основная группа мышц: CHEST, BACK, LEGS, SHOULDERS, ARMS, ABS, CARDIO, STRETCH или FULLBODY.

Безопасность:
- Учитывай травмы, болезни и лекарства: исключай опасные упражнения и давай безопасные замены.
- Нагрузка — по уровню подготовки, без резких скачков; новичкам — освоение техники в первой фазе.

overview — 3–5 предложений о логике программы. generalTips — 3–6 общих советов.
Пиши только по-русски. Отвечай строго в JSON по схеме.`;

/** Added for women: their zones and their own exercises. */
export const WOMAN_PLAN_RULES = `

Женский план:
- Номера каталога с 1001 — женские упражнения с готовыми русскими названиями и рисунками. Бери их охотно, когда подходят инвентарь и уровень;
  остальные номера тоже можно.
- «Зоны внимания» из анкеты: ягодицы, талия и живот, бёдра, внутренняя часть бёдер, руки, грудь, спина и осанка, тазовое дно.
  Выбранным зонам дай больше упражнений и подходов, остальное тело не забывай. Для ягодиц сочетай мостики, наклоны, выпады и отведения.
- Пиши «укрепить», «подтянуть»; не обещай сжечь жир в одном месте.`;

const MUSCLE_ENUM = ["CHEST", "BACK", "LEGS", "SHOULDERS", "ARMS", "ABS", "CARDIO", "STRETCH", "FULLBODY"];

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    overview: { type: "string" },
    generalTips: { type: "array", items: { type: "string" } },
    phases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          weekStart: { type: "integer" },
          weekEnd: { type: "integer" },
          focus: { type: "string" },
          progression: { type: "string" },
          effort: { type: "string" },
          workouts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                dayOfWeek: { type: "integer" },
                title: { type: "string" },
                location: { type: "string", enum: ["Дома", "В зале", "На улице"] },
                durationMin: { type: "integer" },
                kcal: { type: "integer" },
                warmup: { type: "string" },
                cooldown: { type: "string" },
                exercises: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string" },
                      sets: { type: "integer" },
                      reps: { type: "string" },
                      weightKg: { type: "number" },
                      restSec: { type: "integer" },
                      kcal: { type: "integer" },
                      technique: { type: "string" },
                      notes: { type: "string" },
                      catalogId: { type: "integer" },
                      muscle: { type: "string", enum: MUSCLE_ENUM },
                    },
                    required: ["name", "sets", "reps", "weightKg", "restSec", "kcal", "technique", "notes", "catalogId", "muscle"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["dayOfWeek", "title", "location", "durationMin", "kcal", "warmup", "cooldown", "exercises"],
              additionalProperties: false,
            },
          },
        },
        required: ["name", "weekStart", "weekEnd", "focus", "progression", "effort", "workouts"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "overview", "generalTips", "phases"],
  additionalProperties: false,
};

export function planUser(profile: Profile, analysis: ProfileAnalysis | null, days: number[], totalWeeks: number, wishes: string, catalog = ""): string {
  const l: string[] = ["АНКЕТА", profileText(profile), ""];
  if (analysis) {
    l.push("НОРМЫ ПИТАНИЯ", `${analysis.dailyCalories} ккал, белки ${analysis.proteinG} г, жиры ${analysis.fatG} г, углеводы ${analysis.carbsG} г`);
    if (analysis.warnings.length) l.push("Предостережения: " + analysis.warnings.join("; "));
    l.push("");
  }
  l.push("ПАРАМЕТРЫ ПРОГРАММЫ", `- Срок: ${totalWeeks} недель`);
  l.push("- Тренировочные дни: " + [...days].sort((a, b) => a - b).map((d) => `${DAY_FULL[d - 1]} (dayOfWeek=${d})`).join(", "));
  l.push(`- Длительность тренировки: около ${profile.sessionMinutes} мин`);
  l.push("- Доступные места: " + profile.locations.map((x) => labelOf(LOCATION, x)).join(", "));
  if (profile.locations.includes("GYM")) l.push("- В зале есть стандартные тренажёры, штанги и гантели");
  if (wishes.trim()) l.push(`- Пожелания к плану: ${wishes}`);
  if (catalog.trim()) l.push("", "КАТАЛОГ УПРАЖНЕНИЙ (номер: название)", catalog);
  return l.join("\n") + "\n";
}

/** The reply → a safe plan (PlanParser.parse). */
export function parsePlan(text: string, totalWeeks: number): WorkoutPlan {
  return sanitize(JSON.parse(extractJson(text)) as WorkoutPlan, totalWeeks);
}

/** Asks the AI for a plan; returns it linked to the catalog, not yet saved. A few minutes. */
export async function generatePlan(
  s: AiSettings, profile: Profile, analysis: ProfileAnalysis | null, days: number[], wishes: string, totalWeeks: number, catalog: Catalog,
  onProgress?: (chars: number) => void,
): Promise<WorkoutPlan> {
  const reply = await ask(s, "PLAN", PLAN_SYSTEM + (profile.sex === "FEMALE" ? WOMAN_PLAN_RULES : "") + womanRules(profile),
    planUser(profile, analysis, days, totalWeeks, wishes, catalog.promptList(catalogFor(profile, catalog))), PLAN_SCHEMA, 64_000, [], onProgress);
  try {
    const plan = safePlan(linkPlan(parsePlan(reply.text, totalWeeks), catalog), profile, catalog);
    if (!plan.phases.some((f) => f.workouts.length)) throw new Error("empty");
    return plan;
  } catch {
    throw new AiError("Не удалось разобрать план от ИИ. Попробуйте ещё раз.");
  }
}
