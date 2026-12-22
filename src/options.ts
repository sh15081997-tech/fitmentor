// Answer options of the questionnaire: same names and labels as data/model/Options.kt and Habits.kt.
import type { ActivityLevel, Goal } from "./model";

export interface Opt<T extends string = string> { id: T; label: string; hint?: string; emoji?: string }

const list = <T extends string>(rows: [T, string, string?][]): Opt<T>[] => rows.map(([id, label, hint]) => ({ id, label, hint }));
const pics = <T extends string>(rows: [T, string, string][]): Opt<T>[] => rows.map(([id, label, emoji]) => ({ id, label, emoji }));

export const SEX = list<"MALE" | "FEMALE">([["MALE", "Мужской"], ["FEMALE", "Женский"]]);

export const WORK_TYPE = list([["SITTING", "Сидячая"], ["STANDING", "На ногах"], ["PHYSICAL", "Физический труд"], ["NONE", "Не работаю / учусь"]]);

export const ACTIVITY = list<ActivityLevel>([
  ["SEDENTARY", "Минимальная", "Сидячий образ жизни, почти без спорта"],
  ["LIGHT", "Лёгкая", "Прогулки, спорт 1–2 раза в неделю"],
  ["MODERATE", "Средняя", "Спорт 3–4 раза в неделю или работа на ногах"],
  ["HIGH", "Высокая", "Спорт 5–6 раз в неделю или физический труд"],
  ["VERY_HIGH", "Очень высокая", "Ежедневные тяжёлые тренировки или тяжёлый труд"],
]);

export const SLEEP_QUALITY = list([["BAD", "Плохо"], ["OK", "Нормально"], ["GOOD", "Хорошо"]]);
export const ALCOHOL = list([["NONE", "Не пью"], ["RARE", "Редко"], ["WEEKLY", "Каждую неделю"], ["OFTEN", "Часто"]]);

export const FITNESS_LEVEL = list([
  ["BEGINNER", "Новичок", "Тренируюсь редко или начинаю впервые"],
  ["INTERMEDIATE", "Средний", "Тренируюсь регулярно, базу знаю"],
  ["ADVANCED", "Продвинутый", "Давно тренируюсь, уверенная техника"],
]);

const experience = (never: string, pause: string) => list([
  ["NONE", never], ["PAUSE", pause], ["LESS_YEAR", "Меньше года"],
  ["ONE_THREE", "1–3 года"], ["MORE_THREE", "Больше 3 лет"],
]);

export const EXPERIENCE = experience("Никогда не занимался", "Занимался, сейчас перерыв");
export const experienceFor = (sex: "MALE" | "FEMALE") => (sex === "MALE" ? EXPERIENCE : experience("Никогда не занималась", "Занималась, сейчас перерыв"));

export const TRAINING_TIME = list([["MORNING", "Утром"], ["DAY", "Днём"], ["EVENING", "Вечером"], ["ANY", "Как получится"]]);
export const LOCATION = list([["HOME", "Дома"], ["GYM", "В зале"], ["OUTDOOR", "На улице"]]);

export const EQUIPMENT = list([
  ["DUMBBELLS", "Гантели"], ["BARBELL", "Штанга"], ["KETTLEBELL", "Гиря"], ["PULLUP_BAR", "Турник"], ["DIP_BARS", "Брусья"],
  ["BENCH", "Скамья"], ["BANDS", "Резинки / эспандеры"], ["JUMP_ROPE", "Скакалка"], ["MAT", "Коврик"], ["FITBALL", "Фитбол"],
  ["TRX", "Петли TRX"], ["AB_WHEEL", "Ролик для пресса"], ["EXERCISE_BIKE", "Велотренажёр"], ["TREADMILL", "Беговая дорожка"],
  ["BICYCLE", "Велосипед"],
]);

export const DIET_TYPE = list([
  ["REGULAR", "Обычное"], ["VEGETARIAN", "Вегетарианство"], ["VEGAN", "Веганство"], ["PESCATARIAN", "Без мяса, но с рыбой"],
  ["HALAL", "Халяль"], ["OTHER", "Другое"],
]);

export const GOALS = list<Goal>([
  ["LOSE_WEIGHT", "Похудеть", "Снизить вес и процент жира"],
  ["GAIN_MUSCLE", "Набрать мышцы", "Увеличить мышечную массу и силу"],
  ["KEEP_FIT", "Держать форму", "Сохранить вес и тонус"],
  ["RECOMP", "Рельеф", "Сжечь жир, сохранив мышцы"],
  ["ENDURANCE", "Выносливость", "Кардио, бег, дыхание"],
  ["HEALTH", "Здоровье", "Самочувствие, спина, суставы, энергия"],
]);

/** MuscleGroup names used by focusMuscles. */
export const MUSCLES = list([
  ["FULLBODY", "Всё тело"], ["SHOULDERS", "Плечи"], ["ABS", "Пресс"], ["ARMS", "Руки"], ["CHEST", "Грудь"], ["BACK", "Спина"], ["LEGS", "Ноги и ягодицы"],
]);

/** What a woman chooses from: finer zones than the muscle groups (see workouts/zones.ts). */
export const WOMAN_ZONES = list([
  ["GLUTES", "Ягодицы"], ["WAIST", "Талия и живот"], ["THIGHS", "Бёдра"], ["INNER_THIGHS", "Внутренняя часть бёдер"], ["ARMS", "Руки"],
  ["CHEST", "Грудь"], ["BACK", "Спина и осанка"], ["PELVIC_FLOOR", "Тазовое дно"], ["FULLBODY", "Всё тело"],
]);
/** Every zone and group, to name what is saved in focusMuscles. */
export const ALL_ZONES = [...WOMAN_ZONES, ...MUSCLES.filter((m) => !WOMAN_ZONES.some((z) => z.id === m.id))];

// ---- habits (with the same emoji as Habits.kt)
export const OBSTACLE = pics([
  ["NO_TIME", "Не хватает времени", "⏰"], ["MOTIVATION", "Пропадает мотивация", "😩"], ["NO_RESULT", "Нет результата — бросаю", "📉"],
  ["SWEETS", "Тяга к сладкому", "🍩"], ["EVENING", "Переедаю вечером", "🌙"], ["STRESS", "Заедаю стресс", "😤"],
  ["CONFUSED", "Не знаю, что есть", "❓"], ["SOCIAL", "Застолья и гости", "🎉"],
]);
export const CRAVING_TIME = pics([
  ["MORNING", "Утром", "🌅"], ["DAY", "Днём", "☀️"], ["EVENING", "Вечером", "🌆"], ["NIGHT", "Ночью", "🌙"], ["NONE", "Не бывает", "😌"],
]);
export const SNACK_TRIGGER = pics([
  ["HUNGER", "Настоящий голод", "🍽️"], ["BOREDOM", "Скука", "🥱"], ["STRESS", "Стресс, нервы", "😰"], ["TIRED", "Усталость", "😴"],
  ["SCREEN", "За экраном", "📺"], ["COMPANY", "За компанию", "🍕"], ["REWARD", "Награда себе", "🎁"],
]);
export const OVEREATING = pics([
  ["NEVER", "Почти никогда", "🙂"], ["RARE", "Пару раз в месяц", "🤏"], ["WEEKLY", "Раз в неделю", "🔁"],
  ["OFTEN", "Несколько раз в неделю", "😬"], ["DAILY", "Почти каждый день", "🚨"],
]);
export const FOOD_HABIT = pics([
  ["SKIP_BREAKFAST", "Пропускаю завтрак", "🍳"], ["LATE_DINNER", "Плотно ем поздно", "🕙"], ["ON_THE_GO", "Ем на бегу", "🥡"],
  ["FAST_FOOD", "Часто фастфуд", "🍔"], ["SWEET_DRINKS", "Сладкие напитки", "🥤"], ["BIG_PORTIONS", "Большие порции", "🍝"],
  ["FEW_VEGETABLES", "Мало овощей", "🥦"], ["LONG_BREAKS", "Долго без еды", "⌛"],
]);
export const CHANGE_WISH = pics([
  ["LESS_SWEET", "Меньше сладкого", "🍬"], ["NO_LATE_EATING", "Не есть на ночь", "🌙"], ["REGULAR_MEALS", "Есть по режиму", "⏱️"],
  ["MORE_PROTEIN", "Больше белка", "🍗"], ["MORE_VEGETABLES", "Больше овощей", "🥗"], ["LESS_FAST_FOOD", "Меньше фастфуда", "🚫"],
  ["MORE_MOVEMENT", "Больше двигаться", "👟"], ["BETTER_SLEEP", "Лучше спать", "💤"],
]);

export const labelOf = (opts: Opt[], id: string | null | undefined) => opts.find((o) => o.id === id)?.label ?? "";
export const hintOf = (opts: Opt[], id: string | null | undefined) => opts.find((o) => o.id === id)?.hint ?? "";
