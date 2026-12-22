// «Разбор с ИИ» (ai/AdvisorAi.kt): ready questions, the advisor's instructions and the digest of the user's data.
import { PERIODS, currentKg, earliestDay, forecast, logDays, previousRange, range, rangeLength, records, exerciseHistory, round1, startKg, streaks, summary, weeklyTrend, type Period, type ProgressInput } from "../calc/progress";
import { dateOf } from "../dates";
import type { Profile, ProfileAnalysis } from "../model";
import { completion, dayOf, mondayOf } from "../workouts/schedule";
import { profileText } from "./analysis";
import { ask, AiError, type AiSettings } from "./client";

/** Quick questions on the card. [period] = which report goes with it (null = the one selected in «Прогресс»); [weeks] adds weeks. */
export interface AdvisorAction { id: string; title: string; question: string; period: Period | null; weeks: number }

export const ADVISOR_ACTIONS: AdvisorAction[] = [
  { id: "SUCCESS", title: "Мои успехи", question: "Расскажи о моих реальных успехах: что получается, какие цифры выросли, какие привычки держатся. Конкретно, с цифрами и датами.", period: "MONTH", weeks: 5 },
  { id: "MISTAKES", title: "Пропуски и ошибки", question: "Найди мои пропуски и ошибки за последние 2 недели: пропущенные тренировки, дни без записи еды, перебор или недобор калорий и белка, мало воды, сна или шагов. Для каждой — почему это важно и как исправить.", period: "WEEK", weeks: 2 },
  { id: "FIX_WEEK", title: "Что исправить на этой неделе", question: "Составь короткий план на эту неделю: 3–5 конкретных действий, чтобы исправить мои слабые места. Начни с самого важного, у каждого действия — измеримая цель.", period: "WEEK", weeks: 2 },
  { id: "MONTH", title: "Разбор месяца", question: "Разбери мой последний месяц по неделям: вес, питание, тренировки, активность и сон. Что улучшилось, что ухудшилось и что делать в следующем месяце.", period: "MONTH", weeks: 5 },
  { id: "JOURNEY", title: "Разбор всего пути", question: "Разбери весь мой путь с самого начала: с чего я начинал, где я сейчас, главные успехи, повторяющиеся ошибки, насколько я близок к цели и что поменять дальше.", period: "ALL", weeks: 52 },
  { id: "REPORT", title: "Разбор отчёта", question: "Разбери мой отчёт за выбранный период во вкладке «Прогресс» в сравнении с предыдущим периодом: что выросло, что упало, на что обратить внимание.", period: null, weeks: 0 },
  { id: "MOTIVATE", title: "Мотивация", question: "Мотивируй меня продолжать, опираясь только на мои реальные успехи, цифры и цель. Без общих слов: напомни, чего я уже добился и что меня ждёт, если продолжу.", period: "MONTH", weeks: 0 },
];

/** A ready question on another screen: short [label] on the chip, fuller [question] for the AI. */
export interface AiQuick { label: string; question: string }

export const AI_QUICKS: Record<"WEIGHT" | "FOOD" | "WORKOUTS", AiQuick[]> = {
  WEIGHT: [
    { label: "Почему вес скачет?", question: "Почему мой вес скачет изо дня в день? Посмотри мои взвешивания, питание и сон и объясни, что из этого нормально, а что стоит поправить." },
    { label: "Как правильно взвешиваться?", question: "Как мне правильно взвешиваться, чтобы видеть реальную динамику? Учти, как часто я взвешиваюсь сейчас." },
  ],
  FOOD: [
    { label: "Хватает ли мне белка?", question: "Хватает ли мне белка? Посмотри мои последние дни и норму, и скажи, чем добрать белок без перебора калорий." },
    { label: "Что съесть на ужин под мою норму?", question: "Что мне съесть на ужин сегодня, чтобы уложиться в оставшиеся калории и добрать белки, жиры и углеводы? Предложи 2–3 простых варианта с граммовками." },
  ],
  WORKOUTS: [
    { label: "Почему нет прогресса в весах?", question: "Почему у меня нет прогресса в рабочих весах? Посмотри мои тренировки, рекорды, сон и питание и скажи, что поменять." },
    { label: "Как не пропускать тренировки?", question: "Я иногда пропускаю тренировки. Посмотри, в какие дни это бывает, и подскажи, как сделать так, чтобы не пропускать." },
  ],
};

export interface AdvisorTurn { fromUser: boolean; text: string }

export const ADVISOR_SYSTEM = `Ты — ФитМентор, личный тренер и наставник в фитнес-приложении. Отвечай по-русски, на «вы», коротко и по делу, тепло, но честно.

Главное в твоих ответах:
1. Успехи: замечай и называй реальные достижения пользователя с цифрами (рост рабочих весов, серии, дни в норме, снижение веса, выполненные тренировки).
2. Пропуски и ошибки: прямо, без смягчения называй, что идёт не так (пропущенные тренировки, дни без записи еды, перебор или недобор калорий и белка, мало воды, сна, шагов), и объясняй, чем это мешает цели.
3. Исправление: для каждой проблемы — конкретный, выполнимый шаг (что, когда, сколько). Лучше 3 сильных совета, чем 10 общих.
4. Мотивация — только через факты пользователя: что уже получилось и что даст продолжение.
5. Привычки: если в анкете указано, что мешало раньше, когда тянет поесть, из-за чего перекусы и что человек хочет изменить, — связывай советы с этим (например, вечерние перекусы → план ужина и замена перекуса).

Опирайся только на данные ниже, не выдумывай цифры. Если данных мало — так и скажи и подскажи, что начать записывать.
Ты не врач: при болях, болезнях, лекарствах и тревожных симптомах советуй обратиться к врачу.

Формат: обычный текст без markdown — без звёздочек, решёток и таблиц. Короткие абзацы, списки через «•». До 1500 символов.`;

export function advisorUser(digest: string, history: AdvisorTurn[], question: string): string {
  const l = ["ДАННЫЕ ПОЛЬЗОВАТЕЛЯ:", digest];
  if (history.length) {
    l.push("", "РАЗГОВОР ДО ЭТОГО:");
    for (const t of history.slice(-10)) l.push((t.fromUser ? "Пользователь: " : "ФитМентор: ") + t.text.slice(0, 1500));
  }
  l.push("", "НОВОЕ СООБЩЕНИЕ ПОЛЬЗОВАТЕЛЯ:", question);
  return l.join("\n");
}

/** Markdown the model may still add (**bold**, # headings, - lists) → plain text. */
export function cleanAdvice(text: string): string {
  return text
    .replace(/\*\*([\s\S]+?)\*\*/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .trim();
}

// ---------------------------------------------------------------- digest

const MON_SHORT = ["янв.", "февр.", "мар.", "апр.", "мая", "июн.", "июл.", "авг.", "сент.", "окт.", "нояб.", "дек."];
const MON_FULL = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

const n1 = (d: number) => (d % 1 === 0 ? String(d) : d.toFixed(1).replace(".", ","));
const short = (e: number) => { const d = dateOf(e); return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`; };
const day = (e: number) => `${short(e)}, ${WD[dateOf(e).getDay()]}`;
const full = (e: number) => { const d = dateOf(e); return `${d.getDate()} ${MON_FULL[d.getMonth()]} ${d.getFullYear()} г.`; };
const hm = (min: number) => `${Math.floor(min / 60)} ч ${min % 60} мин`;
const signed = (v: number) => (v > 0 ? "+" : "") + n1(v);

/** Everything the advisor knows about the user, as compact Russian text (AdvisorDigest.build). */
export function advisorDigest(profile: Profile | null, analysis: ProfileAnalysis | null, inp: ProgressInput | null, period: Period, days = 14, weeks = 0): string {
  const l: string[] = [];
  if (profile) l.push("АНКЕТА:", profileText(profile));
  else l.push("Анкета не заполнена.");
  if (analysis) {
    l.push("", `НОРМЫ В ДЕНЬ: ${analysis.dailyCalories} ккал, белки ${analysis.proteinG} г, жиры ${analysis.fatG} г, углеводы ${analysis.carbsG} г, вода ${analysis.waterMl} мл` +
      (analysis.manual ? " (заданы вручную)" : ""));
  }
  if (!inp) return l.join("\n").trimEnd();
  const today = inp.today;
  if (inp.plan) l.push("", `ПЛАН ТРЕНИРОВОК: «${inp.plan.title}», ${inp.plan.trainingDays?.length ?? 0} раз в неделю.`);

  l.push("", `ПОСЛЕДНИЕ ${days} ДНЕЙ (сегодня — ${full(today)}):`);
  const health = new Map(inp.health.map((h) => [h.epochDay, h]));
  const weights = new Map(inp.weights.map((w) => [w.epochDay, w.kg]));
  const logs = new Map<number, ProgressInput["logs"]>();
  for (const x of inp.logs) logs.set(x.epochDay, [...(logs.get(x.epochDay) ?? []), x]);
  const planned = new Set<number>();
  if (inp.plan) for (let d = today - days + 1; d <= today; d++) if (dayOf(inp.plan, d).workouts.length) planned.add(d);
  for (let d = today; d > today - days; d--) {
    const parts: string[] = [];
    const f = inp.food.get(d);
    parts.push(f && f.kcal > 0 ? `еда ${Math.round(f.kcal)} ккал (Б ${Math.round(f.protein)} / Ж ${Math.round(f.fat)} / У ${Math.round(f.carbs)})` : "еда не записана");
    const w = inp.water.get(d);
    if (w && w > 0) parts.push(`вода ${n1(round1(w / 1000))} л`);
    const h = health.get(d);
    if (h?.steps) parts.push(`шаги ${h.steps}`);
    if (h?.activeKcal) parts.push(`активность ${h.activeKcal} ккал`);
    if (h?.sleepMinutes) parts.push(`сон ${hm(h.sleepMinutes)}`);
    const lg = logs.get(d);
    if (lg) parts.push(`тренировка: ${lg.reduce((a, x) => a + x.kcal, 0)} ккал, ${lg.reduce((a, x) => a + x.minutes, 0)} мин`);
    else if (planned.has(d) && d < today) parts.push("ПРОПУЩЕНА запланированная тренировка");
    else if (planned.has(d)) parts.push("тренировка запланирована на сегодня");
    const kg = weights.get(d);
    if (kg != null) parts.push(`вес ${n1(kg)} кг`);
    l.push(`- ${day(d)}: ${parts.join(", ")}`);
  }

  if (weeks > 0) weekly(l, inp, weeks);

  const first = earliestDay(inp);
  const r = range(period, today, first);
  const s = summary(inp, r);
  const prevR = previousRange(r);
  const prev = period !== "ALL" && (first ?? today) <= prevR.to ? summary(inp, prevR) : null;
  const [done, plannedN] = completion(inp.plan, logDays(inp), r.from, r.to, today);
  const label = PERIODS.find((p) => p.id === period)!.label;
  l.push("", `ОТЧЁТ ВО ВКЛАДКЕ «ПРОГРЕСС» за период «${label}» (${day(r.from)} — ${day(r.to)})` + (prev ? ", в скобках — предыдущий такой же период:" : ":"));
  const line = (name: string, now: string | null, before?: string | null) => { if (now != null) l.push(`- ${name}: ${now}` + (before != null ? ` (${before})` : "")); };
  line("тренировок", `${done}` + (plannedN > 0 ? ` из ${plannedN} запланированных` : ""), prev ? String(prev.workouts) : null);
  line("поднято за тренировки", `${Math.round(s.tonnage)} кг`, prev ? `${Math.round(prev.tonnage)} кг` : null);
  line("сожжено на тренировках", `${s.workoutKcal} ккал`, prev ? `${prev.workoutKcal} ккал` : null);
  line("калорий в среднем в день", s.avgKcal != null ? String(Math.round(s.avgKcal)) : null, prev?.avgKcal != null ? String(Math.round(prev.avgKcal)) : null);
  line("воды в среднем в день", s.avgWaterMl != null ? `${n1(round1(s.avgWaterMl / 1000))} л` : null, prev?.avgWaterMl != null ? `${n1(round1(prev.avgWaterMl / 1000))} л` : null);
  line("шагов в среднем в день", s.avgSteps != null ? String(Math.round(s.avgSteps)) : null, prev?.avgSteps != null ? String(Math.round(prev.avgSteps)) : null);
  line("сна в среднем", s.avgSleepMin != null ? hm(Math.round(s.avgSleepMin)) : null, prev?.avgSleepMin != null ? hm(Math.round(prev.avgSleepMin)) : null);
  line("изменение веса", s.weightChange != null ? `${signed(round1(s.weightChange))} кг` : null, prev?.weightChange != null ? `${signed(round1(prev.weightChange))} кг` : null);

  const st = streaks(inp);
  l.push(`- серии: еда записывается ${st.food} дн. подряд (рекорд ${st.bestFood}), норма воды ${st.water} дн. подряд (рекорд ${st.bestWater}), недель без пропуска тренировок подряд: ${st.perfectWeeks}`);

  const current = currentKg(inp);
  const start = startKg(inp);
  const trend = weeklyTrend(inp.weights, today);
  const firstWeigh = inp.weights.slice().sort((a, b) => a.epochDay - b.epochDay)[0];
  const fc = current != null && inp.targetKg != null ? forecast(current, inp.targetKg, trend, today) : null;
  l.push("", `ВЕС: старт ${start != null ? n1(start) : "—"} кг` + (firstWeigh ? ` (${short(firstWeigh.epochDay)})` : "") +
    `, сейчас ${current != null ? n1(current) : "—"} кг, цель ${inp.targetKg != null ? n1(inp.targetKg) : "—"} кг` +
    (trend != null ? `, тренд ${signed(round1(trend))} кг/нед` : "") +
    (fc != null ? `, при таком темпе цель к ${full(fc)}` : ""));
  if (first != null) l.push(`Пользуется приложением с ${full(first)} (${today - first + 1} дн.).`);
  const recs = records(exerciseHistory(inp.logs)).sort((a, b) => b.epochDay - a.epochDay).slice(0, 6);
  if (recs.length) l.push("РЕКОРДЫ: " + recs.map((x) => `${x.name} ${n1(x.kg)} кг × ${x.reps} (было ${n1(x.firstKg)})`).join("; "));
  return l.join("\n").trimEnd();
}

/** Week-by-week summary (newest first), from the first recorded day at most [max] weeks back. */
function weekly(l: string[], inp: ProgressInput, max: number) {
  const today = inp.today;
  const monday = mondayOf(today);
  const first = earliestDay(inp);
  if (first == null) return;
  const count = Math.min(max, Math.floor((monday - mondayOf(first)) / 7) + 1);
  if (count <= 0) return;
  l.push("", "ПО НЕДЕЛЯМ (новые сверху):");
  for (let i = 0; i < count; i++) {
    const from = monday - 7 * i;
    const r = { from, to: Math.min(from + 6, today) };
    const s = summary(inp, r);
    const [done, planned] = completion(inp.plan, logDays(inp), r.from, r.to, today);
    const w = inp.weights.filter((x) => x.epochDay >= r.from && x.epochDay <= r.to).sort((a, b) => a.epochDay - b.epochDay);
    let foodDays = 0;
    inp.food.forEach((t, d) => { if (d >= r.from && d <= r.to && t.kcal > 0) foodDays++; });
    const parts = [
      `тренировок ${done}` + (planned > 0 ? `/${planned}` : ""),
      `еда записана ${foodDays}/${rangeLength(r)} дн.`,
      s.avgKcal != null ? `ккал ср. ${Math.round(s.avgKcal)}` : null,
      s.avgWaterMl != null ? `вода ср. ${n1(round1(s.avgWaterMl / 1000))} л` : null,
      s.avgSteps != null ? `шаги ср. ${Math.round(s.avgSteps)}` : null,
      s.avgSleepMin != null ? `сон ср. ${hm(Math.round(s.avgSleepMin))}` : null,
      w.length ? `вес ${n1(w[0].kg)}→${n1(w[w.length - 1].kg)} кг` : null,
    ].filter((x): x is string => x != null);
    l.push(`- нед. с ${short(from)}: ${parts.join(", ")}`);
  }
}

/** One answer; [onText] gets the cleaned text so far while it is being written. */
export async function advisorAnswer(s: AiSettings, digest: string, history: AdvisorTurn[], question: string, onText?: (soFar: string) => void, rules = ""): Promise<string> {
  const reply = await ask(s, "ADVICE", ADVISOR_SYSTEM + rules, advisorUser(digest, history, question), undefined, 4_000, [], undefined, onText ? (t) => onText(cleanAdvice(t)) : undefined);
  const text = cleanAdvice(reply.text);
  if (!text) throw new AiError("ИИ вернул пустой ответ. Попробуйте ещё раз.");
  return text;
}
