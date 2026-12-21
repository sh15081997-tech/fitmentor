// Food AI: count a meal from text or a photo, fix the list in a chat, read a nutrition label,
// review the diet. Same prompts and JSON schemas as ai/FoodAi.kt on Android.
import type { FoodItem } from "../food/library";
import { AiError, ask, extractJson, type AiSettings } from "./client";

const SYSTEM = `Ты — нутрициолог в приложении «ФитМентор». Оцени калорийность и БЖУ того, что съел пользователь.
Пользователь живёт то в России, то в Саудовской Аравии — учитывай обе кухни.

Правила:
- Разбей еду на отдельные блюда или продукты (items). Хлеб, соус, напиток — отдельными позициями.
- grams — вес порции в граммах (для напитков — миллилитры). Если вес не указан, оцени типичную
  порцию; на фото оценивай размер по посуде и столовым приборам.
- kcal, proteinG, fatG, carbsG — на всю порцию, не на 100 г. Используй типичные справочные значения.
- Названия — коротко по-русски. Если блюдо есть в справочнике ниже, пиши название ТОЧНО как в
  справочнике (приложение возьмёт оттуда калорийность на 100 г).
- comment — 1–2 предложения: какие допущения сделал (вес, жирность, способ приготовления).
- Если на фото или в тексте нет еды, верни isFood = false, пустой items и объясни в comment.
- Отвечай строго в JSON по схеме.`;

const REFINE = `
Сейчас пользователь исправляет уже распознанный список. Тебе дан текущий список и его просьба.
Верни ПОЛНЫЙ новый список (все позиции, не только изменённые): поправь вес, состав, способ
приготовления, добавь или убери позиции — как просит пользователь. Остальное не трогай.
comment — коротко, что именно ты изменил (одно-два предложения).`;

const SCHEMA = {
  type: "object",
  properties: {
    isFood: { type: "boolean" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" }, grams: { type: "number" }, kcal: { type: "integer" },
          proteinG: { type: "number" }, fatG: { type: "number" }, carbsG: { type: "number" },
        },
        required: ["name", "grams", "kcal", "proteinG", "fatG", "carbsG"],
        additionalProperties: false,
      },
    },
    comment: { type: "string" },
  },
  required: ["isFood", "items", "comment"],
  additionalProperties: false,
};

const LABEL_SYSTEM = `Ты читаешь таблицу пищевой ценности на упаковке продукта (фото). Языки: русский, арабский, английский.
Верни значения НА 100 г (или на 100 мл для напитков). Если на этикетке указано только на порцию —
пересчитай на 100 г по весу порции. Энергию в кДж переведи в ккал (÷ 4,184).
name — название продукта как на упаковке (на языке упаковки), brand — бренд, если виден.
servingGrams — вес/объём одной порции, packageGrams — вес/объём упаковки (0, если не видно).
liquid — true для напитков. isLabel = false, если таблицы на фото нет или её не прочитать.
comment — коротко, что было неразборчиво. Отвечай строго в JSON по схеме.`;

const LABEL_SCHEMA = {
  type: "object",
  properties: {
    isLabel: { type: "boolean" }, name: { type: "string" }, brand: { type: "string" },
    kcal100: { type: "number" }, protein100: { type: "number" }, fat100: { type: "number" }, carbs100: { type: "number" },
    servingGrams: { type: "number" }, packageGrams: { type: "number" }, liquid: { type: "boolean" }, comment: { type: "string" },
  },
  required: ["isLabel", "name", "brand", "kcal100", "protein100", "fat100", "carbs100", "servingGrams", "packageGrams", "liquid", "comment"],
  additionalProperties: false,
};

const REVIEW_SYSTEM = `Ты — дружелюбный спортивный нутрициолог в приложении «ФитМентор». Разбери питание пользователя
за указанный период с учётом его цели, норм и тренировок. Пиши по-русски, просто и конкретно,
обращайся на «ты». Пользователь живёт то в России, то в Саудовской Аравии: предлагай продукты,
которые легко купить там и там, и опирайся на то, что он уже ест.

- summary — 2–3 предложения: общий итог периода.
- good — что получается хорошо (0–4 пункта).
- issues — что не так, с цифрами: «белка в среднем 95 г при норме 151» (0–5 пунктов).
- tips — конкретные советы: какие продукты и в каком количестве добавить или заменить (2–6 пунктов).
- nextMeal — если период включает сегодня: что съесть до конца дня, чтобы закрыть норму
  (конкретные блюда с граммами и примерными ккал/белком); иначе — идея на завтра.
Не ставь диагнозов и не советуй лекарства. Отвечай строго в JSON по схеме.`;

const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    good: { type: "array", items: { type: "string" } },
    issues: { type: "array", items: { type: "string" } },
    tips: { type: "array", items: { type: "string" } },
    nextMeal: { type: "string" },
  },
  required: ["summary", "good", "issues", "tips", "nextMeal"],
  additionalProperties: false,
};

export interface FoodEstimate { isFood: boolean; items: FoodItem[]; comment: string }
export interface LabelReading {
  isLabel: boolean; name: string; brand: string; kcal100: number; protein100: number; fat100: number; carbs100: number;
  servingGrams: number; packageGrams: number; liquid: boolean; comment: string;
}
export interface NutritionReview { summary: string; good: string[]; issues: string[]; tips: string[]; nextMeal: string }

const BAD_REPLY = "Не удалось разобрать ответ ИИ. Попробуйте ещё раз.";

const withDictionary = (base: string, names: string[]) => (names.length ? `${base}\n\nСправочник блюд (названия):\n${names.join("; ")}` : base);

const r1 = (d: number) => Math.round(d * 10) / 10;
const clamp = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(+(v as number)) ? +(v as number) : 0));

export function sanitize(i: any): FoodItem {
  return {
    name: String(i?.name ?? "").trim(),
    grams: r1(clamp(i?.grams, 0, 5000)),
    kcal: Math.round(clamp(i?.kcal, 0, 10000)),
    proteinG: r1(clamp(i?.proteinG, 0, 1000)),
    fatG: r1(clamp(i?.fatG, 0, 1000)),
    carbsG: r1(clamp(i?.carbsG, 0, 1000)),
  };
}

export function parseEstimate(text: string): FoodEstimate {
  try {
    const o = JSON.parse(extractJson(text));
    return { isFood: o.isFood !== false, items: (Array.isArray(o.items) ? o.items : []).map(sanitize).filter((i: FoodItem) => i.name), comment: String(o.comment ?? "") };
  } catch {
    throw new AiError(BAD_REPLY);
  }
}

export async function fromText(s: AiSettings, names: string[], description: string): Promise<FoodEstimate> {
  return parseEstimate((await ask(s, "FOOD_TEXT", withDictionary(SYSTEM, names), `Что я съел: ${description}`, SCHEMA, 4_000)).text);
}

export async function fromPhoto(s: AiSettings, names: string[], jpeg: string, caption: string): Promise<FoodEstimate> {
  const user = "Оцени еду на фото." + (caption.trim() ? ` Уточнение от пользователя: ${caption.trim()}` : "");
  return parseEstimate((await ask(s, "FOOD_PHOTO", withDictionary(SYSTEM, names), user, SCHEMA, 4_000, [jpeg])).text);
}

/** Correction chat: text only — the photo is not sent again. */
export async function refine(s: AiSettings, names: string[], origin: string, items: FoodItem[], history: string[], message: string): Promise<FoodEstimate> {
  const lines = [`Исходно: ${origin}`, "Текущий список (JSON):", JSON.stringify(items)];
  if (history.length) lines.push("Прошлые просьбы пользователя (уже учтены в списке):", ...history.map((h) => `- ${h}`));
  const user = lines.join("\n") + `\nНовая просьба: ${message}`;
  return parseEstimate((await ask(s, "FOOD_TEXT", withDictionary(SYSTEM + "\n" + REFINE, names), user, SCHEMA, 4_000)).text);
}

export async function readLabel(s: AiSettings, jpeg: string): Promise<LabelReading> {
  const reply = await ask(s, "FOOD_PHOTO", LABEL_SYSTEM, "Прочитай таблицу пищевой ценности на фото.", LABEL_SCHEMA, 2_000, [jpeg]);
  try {
    const o = JSON.parse(extractJson(reply.text));
    const n = (v: unknown) => (Number.isFinite(+(v as number)) ? +(v as number) : 0);
    return {
      isLabel: !!o.isLabel, name: String(o.name ?? ""), brand: String(o.brand ?? ""), kcal100: n(o.kcal100), protein100: n(o.protein100), fat100: n(o.fat100),
      carbs100: n(o.carbs100), servingGrams: n(o.servingGrams), packageGrams: n(o.packageGrams), liquid: !!o.liquid, comment: String(o.comment ?? ""),
    };
  } catch {
    throw new AiError(BAD_REPLY);
  }
}

export async function reviewDiet(s: AiSettings, context: string): Promise<NutritionReview> {
  const reply = await ask(s, "NUTRITION_REVIEW", REVIEW_SYSTEM, context, REVIEW_SCHEMA, 3_000);
  try {
    const o = JSON.parse(extractJson(reply.text));
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return { summary: String(o.summary ?? ""), good: list(o.good), issues: list(o.issues), tips: list(o.tips), nextMeal: String(o.nextMeal ?? "") };
  } catch {
    throw new AiError(BAD_REPLY);
  }
}
