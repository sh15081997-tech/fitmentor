// Pregnancy, breastfeeding and the months after birth: what they change in the norms and in the training.
// Extra energy, protein and water: МР 2.3.1.0253-21 (Роспотребнадзор, 2021), table 19 and the text about drinking.
// Only in the web version: Android ignores these fields of the questionnaire.
import { epochDay } from "../dates";
import type { Goal, Profile } from "../model";

export type WomanState = "NONE" | "PREGNANT" | "BREASTFEEDING" | "POSTPARTUM";
export type Feeding = "FULL" | "MIXED";

/** The fields added to the questionnaire (all optional: old profiles don't have them). */
export interface WomanFields {
  womanState?: WomanState;
  /** The first day of pregnancy week 0 (obstetric count), so the week moves on by itself. */
  pregnancyStartDay?: number | null;
  prePregnancyKg?: number | null;
  birthDay?: number | null;
  feeding?: Feeding | null;
  cesarean?: boolean | null;
  /** What to spare: separated belly muscles, leaking urine, low back or pelvis pain, a scar that bothers. */
  diastasis?: boolean;
  leak?: boolean;
  backPain?: boolean;
  scar?: boolean;
}
export type Issue = "diastasis" | "leak" | "backPain" | "scar";
export const ISSUES: { id: Issue; label: string }[] = [
  { id: "diastasis", label: "Диастаз" }, { id: "leak", label: "Недержание" }, { id: "backPain", label: "Боль в пояснице или тазу" }, { id: "scar", label: "Беспокоит шов" },
];
/** In pregnancy its own stricter rules apply, so the marks wait. */
export const issuesOf = (p: Profile | null, today = epochDay()): Issue[] =>
  !p || p.sex !== "FEMALE" || isPregnant(p, today) ? [] : ISSUES.filter((i) => fields(p)[i.id]).map((i) => i.id);

export const fields = (p: Profile) => p as Profile & WomanFields;
export const FULL_TERM = 40;
export const MAX_WEEK = 42;
/** Losing weight is offered only from this week after the birth. */
export const LOSS_FROM_WEEK = 8;
/** Kg a week while breastfeeding. */
export const MAX_LOSS_FEEDING = 0.5;
/** The body recovers and the special exercise rules apply for this long. */
const RECOVERY_WEEKS = 26;

/** What applies today: a man never has one, «недавно родила» ends after a year. */
export function womanState(p: Profile, today = epochDay()): WomanState {
  if (p.sex !== "FEMALE") return "NONE";
  const f = fields(p);
  switch (f.womanState) {
    case "PREGNANT": return f.pregnancyStartDay != null ? "PREGNANT" : "NONE";
    case "BREASTFEEDING": return f.birthDay != null ? "BREASTFEEDING" : "NONE";
    case "POSTPARTUM": return f.birthDay != null && today - f.birthDay < 365 ? "POSTPARTUM" : "NONE";
    default: return "NONE";
  }
}

export const isPregnant = (p: Profile, today = epochDay()) => womanState(p, today) === "PREGNANT";
export const pregnancyWeek = (p: Profile, today = epochDay()) => Math.max(0, Math.floor((today - (fields(p).pregnancyStartDay ?? today)) / 7));
export const trimester = (week: number): 1 | 2 | 3 => (week < 14 ? 1 : week < 28 ? 2 : 3);
export const weeksSinceBirth = (p: Profile, today = epochDay()) => Math.max(0, Math.floor((today - (fields(p).birthDay ?? today)) / 7));
export const babyMonths = (p: Profile, today = epochDay()) => Math.max(0, Math.floor((today - (fields(p).birthDay ?? today)) / 30.44));

/** After birth and still recovering: special exercise rules. */
export const recovering = (p: Profile, today = epochDay()) => {
  const s = womanState(p, today);
  return (s === "BREASTFEEDING" || s === "POSTPARTUM") && weeksSinceBirth(p, today) < RECOVERY_WEEKS;
};

export interface Extra { kcal: number; proteinG: number; waterMl: number }
const NO_EXTRA: Extra = { kcal: 0, proteinG: 0, waterMl: 0 };

export function extra(p: Profile, today = epochDay()): Extra {
  const s = womanState(p, today);
  if (s === "PREGNANT") {
    const t = trimester(pregnancyWeek(p, today));
    return t === 1 ? NO_EXTRA : t === 2 ? { kcal: 250, proteinG: 10, waterMl: 300 } : { kcal: 350, proteinG: 30, waterMl: 300 };
  }
  if (s === "BREASTFEEDING") {
    const m = babyMonths(p, today);
    const full: Extra = m < 6 ? { kcal: 500, proteinG: 40, waterMl: 700 } : { kcal: 450, proteinG: 30, waterMl: 700 };
    // The table is for full breastfeeding. Partly fed babies take less milk: about 60 % (an estimate), after a year about half.
    const k = m >= 12 ? 0.5 : fields(p).feeding === "MIXED" && m < 6 ? 0.6 : 1;
    const r = (v: number, step: number) => Math.round((v * k) / step) * step;
    return { kcal: r(full.kcal, 10), proteinG: r(full.proteinG, 1), waterMl: r(full.waterMl, 50) };
  }
  return NO_EXTRA;
}

/** Weight for the formulas: in pregnancy the weight before it, the extra energy is added separately. */
export function formulaWeight(p: Profile, kg = p.weightKg, today = epochDay()): number {
  const pre = fields(p).prePregnancyKg;
  return isPregnant(p, today) && pre != null && pre > 0 ? pre : kg;
}

/** Goals that lower or raise the weight need the body to be ready for it. */
export function goalAllowed(p: Profile, goal: Goal, today = epochDay()): boolean {
  const s = womanState(p, today);
  if (s === "PREGNANT") return goal === "KEEP_FIT" || goal === "HEALTH";
  if ((s === "BREASTFEEDING" || s === "POSTPARTUM") && weeksSinceBirth(p, today) < LOSS_FROM_WEEK) return goal === "KEEP_FIT" || goal === "HEALTH";
  return true;
}

/** Makes the answers agree: no weight goal when it isn't allowed, no extra-hard calorie spreading in pregnancy. */
export function sanitizeWoman(p: Profile, today = epochDay()): Profile {
  let n = p;
  if (!goalAllowed(n, n.goal, today)) n = { ...n, goal: "HEALTH" };
  if (n.goal !== p.goal) n = { ...n, targetWeightKg: null, paceKgPerWeek: null };
  if (isPregnant(n, today) && (n.addWorkoutKcal || n.moreOnTrainingDays)) n = { ...n, addWorkoutKcal: false, moreOnTrainingDays: false };
  return n;
}

export function womanErrors(p: Profile, today = epochDay()): string[] {
  const f = fields(p);
  if (p.sex !== "FEMALE") return [];
  if (f.womanState === "BREASTFEEDING" || f.womanState === "POSTPARTUM") {
    if (f.birthDay == null) return ["Укажите дату рождения ребёнка"];
    if (f.birthDay > today) return ["Дата рождения ребёнка ещё не наступила"];
    if (today - f.birthDay > 365 * 4) return ["Проверьте дату рождения ребёнка"];
  }
  return [];
}

/** Recommended gain for the whole pregnancy with one baby, by the BMI before it (Institute of Medicine, 2009). */
export function pregnancyGain(p: Profile): [number, number] {
  const kg = fields(p).prePregnancyKg ?? p.weightKg;
  const bmi = kg / (p.heightCm / 100) ** 2;
  return bmi < 18.5 ? [12.5, 18] : bmi < 25 ? [11.5, 16] : bmi < 30 ? [7, 11.5] : [5, 9];
}

const word = (n: number, one: string, few: string, many: string) => {
  const a = n % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
};
export const babyAge = (p: Profile, today = epochDay()) => {
  const w = weeksSinceBirth(p, today), m = babyMonths(p, today);
  return m < 3 ? `${w} ${word(w, "неделя", "недели", "недель")}` : `${m} ${word(m, "месяц", "месяца", "месяцев")}`;
};

/** «Беременность, 22-я неделя» — for the profile row, norms and the AI. */
export function stateLabel(p: Profile, today = epochDay()): string {
  switch (womanState(p, today)) {
    case "PREGNANT": { const w = pregnancyWeek(p, today); return `Беременность, ${w} ${word(w, "неделя", "недели", "недель")}`; }
    case "BREASTFEEDING": return `Кормление грудью, ребёнку ${babyAge(p, today)}`;
    case "POSTPARTUM": return `После родов: ${babyAge(p, today)}`;
    default: return "";
  }
}

// ---------------------------------------------------------------- the workout plan

/** A plan made for another state isn't safe any more. */
export type PlanFor = "NONE" | "PREGNANT" | "AFTER_BIRTH";
export const planFor = (p: Profile, today = epochDay()): PlanFor =>
  isPregnant(p, today) ? "PREGNANT" : recovering(p, today) ? "AFTER_BIRTH" : "NONE";

export function planUnsafe(p: Profile | null, plan: { [k: string]: unknown } | null, today = epochDay()): boolean {
  if (!p || !plan) return false;
  const need = planFor(p, today);
  if (need === "NONE") return false;
  return plan.madeFor !== need;
}

/** A pregnancy plan ends with the pregnancy. */
export const planWeeks = (p: Profile, weeks: number, today = epochDay()) =>
  isPregnant(p, today) ? Math.max(1, Math.min(weeks, FULL_TERM - pregnancyWeek(p, today))) : weeks;

export const STOP_SIGNS = "Сразу остановитесь и свяжитесь с врачом, если появились: кровотечение, подтекание вод, боль в животе или груди, " +
  "регулярные схватки, одышка ещё до нагрузки, головокружение, головная боль, слабость, боль или отёк в икре.";

/** Rules for the AI, added to the system text of every request that gives norms or exercises. */
export function womanRules(p: Profile | null, today = epochDay()): string {
  if (!p || p.sex !== "FEMALE") return "";
  const out = ["", "Пользователь — женщина: обращайся на «вы» и используй женский род («вы сделали», «готова», «занималась»)."];
  const s = womanState(p, today);
  if (s === "PREGNANT") {
    const w = pregnancyWeek(p, today);
    out.push(
      `ОНА БЕРЕМЕННА: сейчас ${w}-я акушерская неделя, ${trimester(w)}-й триместр. Это важнее всех остальных правил:`,
      "- никакого дефицита калорий и похудения: калории не ниже «Калории под цель» из расчёта; недельный темп веса не цель, ставь 0;",
      "- нагрузка умеренная: во время упражнения можно спокойно разговаривать (усилие 3–5 из 10), без отказа и рекордов;",
      "- исключи: прыжки и бег с нуля, скручивания и подъёмы корпуса, упражнения лёжа на животе, лёжа на спине после 12-й недели,",
      "  глубокие скручивания корпуса, задержку дыхания и натуживание, тяжёлые веса, упражнения с риском падения и удара в живот, жару;",
      "- давай: ходьбу, упражнения стоя, сидя, на боку и на четвереньках, спину и ягодицы, мышцы тазового дна, дыхание, мягкую растяжку;",
      "- учитывай, что неделя растёт: каждая следующая фаза легче и устойчивее предыдущей;",
      "- не советуй диеты, голодание, жиросжигатели и добавки; алкоголь полностью исключён; напомни про врача.",
    );
  } else if (s !== "NONE") {
    const w = weeksSinceBirth(p, today);
    out.push(`ОНА НЕДАВНО РОДИЛА: прошло ${w} нед.${fields(p).cesarean ? ", было кесарево сечение" : ""}.${s === "BREASTFEEDING" ? " Она КОРМИТ ГРУДЬЮ." : ""}`);
    if (recovering(p, today)) {
      out.push(
        "- начинай с дыхания, мышц тазового дна, глубоких мышц живота, ходьбы; нагрузку повышай постепенно;",
        w < 12 ? "- прошло меньше 12 недель: без прыжков, бега, скручиваний, подъёмов корпуса, длинных планок и тяжёлых весов;" : "- прыжки, бег и упражнения на пресс — только если нет подтекания мочи, тяжести внизу и расхождения живота; предупреди об этом;",
        ...(fields(p).cesarean ? ["- после кесарева береги шов: без натяжения и сильного напряжения живота в первые месяцы;"] : []),
      );
    }
    if (s === "BREASTFEEDING") out.push(
      `- калории уже включают затраты на молоко; не опускай их ниже 1800, похудение не быстрее ${String(MAX_LOSS_FEEDING).replace(".", ",")} кг в неделю${w < LOSS_FROM_WEEK ? ", а сейчас — никакого похудения" : ""};`,
      "- не советуй диеты, голодание, жиросжигатели и добавки; тренироваться удобнее после кормления; пить больше воды.",
    );
  }
  const has = issuesOf(p, today);
  if (has.includes("diastasis")) out.push("- У НЕЁ ДИАСТАЗ (расхождение прямых мышц живота): без скручиваний, подъёмов корпуса и обеих ног, полных планок, отжиманий от пола, прыжков и тяжёлых весов; давай глубокие мышцы живота на выдохе, ягодицы, спину. Если живот выпирает посередине, упражнение упростить. Не обещай, что расхождение сомкнётся полностью;");
  if (has.includes("leak")) out.push("- бывает недержание мочи: без прыжков, бега и натуживания, усилие на выдохе, мышцы тазового дна; посоветуй врача, если не проходит;");
  if (has.includes("backPain")) out.push("- болит поясница или таз: без тяжёлых наклонов и тяг, амплитуда без боли; посоветуй врача, если боль сильная или не проходит;");
  if (has.includes("scar")) out.push("- беспокоит шов после операции: без растяжения и сильного напряжения живота, при боли, покраснении или выделениях — к врачу;");
  return out.join("\n");
}
