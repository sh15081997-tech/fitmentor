// First-run questionnaire (ui/onboarding/Wizard.kt + OnboardingViewModel.kt): one question per screen,
// then the plan is calculated (AI or formulas), the forecast and the norms are shown.
import { useEffect, useRef, useState } from "preact/hooks";
import { analyzeWithAi, longRuDate } from "../ai/analysis";
import { AiError } from "../ai/client";
import { hasKey } from "../ai/keys";
import { parseProvider, TITLE } from "../ai/providers";
import { buildForecast, localAnalysis } from "../calc/forecast";
import { dailyCalories } from "../calc/nutrition";
import * as Paces from "../calc/paces";
import { epochDay } from "../dates";
import { DEFAULT_PROFILE, type Profile, type ProfileAnalysis } from "../model";
import * as O from "../options";
import { getState, saveProfile, useAppState } from "../store";
import { KeyForm, useKeyForm } from "./AiSetup";
import { useOpenBackup, WHY_BACKUP } from "./Backup";
import { Chips, Counter, Errors, Lvl, Measure, NumRow, Opt, Q, ru1, TextArea, Tile, toggle } from "./controls";
import { Icons } from "./icons";
import { Window } from "./kit";
import { AnalysisRing, ForecastChart, ForecastTimeline, Milestones, NormsView, PaceSlider, useCreep, WorkoutKcalChoice } from "./Norms";

export const DISCLAIMER =
  "ФитМентор — помощник, а не врач. Советы ИИ не заменяют консультацию специалиста. " +
  "Если у вас есть заболевания или травмы, обсудите нагрузки и питание с врачом.";

type Page =
  | "WELCOME" | "API_KEY" | "GOAL" | "SEX" | "AGE" | "BODY" | "TARGET" | "INFO_YOYO" | "ACTIVITY" | "SLEEP" | "INFO_MUSCLE"
  | "HABITS_PAST" | "HABITS_SNACKS" | "HABITS_FOOD" | "INFO_SATIETY" | "HEALTH" | "FITNESS" | "TRAINING" | "INFO_PROTEIN"
  | "FOOD" | "CALC" | "FORECAST" | "NORMS";

const ALL: [Page, string | null][] = [
  ["WELCOME", null], ["API_KEY", null], ["GOAL", "Цель"], ["SEX", "О вас"], ["AGE", "О вас"], ["BODY", "О вас"], ["TARGET", "Цель"],
  ["INFO_YOYO", "Полезно знать"], ["ACTIVITY", "Образ жизни"], ["SLEEP", "Образ жизни"], ["INFO_MUSCLE", "Полезно знать"],
  ["HABITS_PAST", "Привычки"], ["HABITS_SNACKS", "Привычки"], ["HABITS_FOOD", "Привычки"], ["INFO_SATIETY", "Полезно знать"],
  ["HEALTH", "Здоровье"], ["FITNESS", "Подготовка"], ["TRAINING", "Тренировки"], ["INFO_PROTEIN", "Полезно знать"], ["FOOD", "Питание"],
  ["CALC", null], ["FORECAST", null], ["NORMS", null],
];
const SECTION = new Map(ALL);
const ORDER = ALL.map(([p]) => p);
const QUESTIONS = ORDER.slice(ORDER.indexOf("GOAL"), ORDER.indexOf("FOOD") + 1);

const STRESS = ["Спокойно", "Небольшой", "Средний", "Высокий", "Постоянный"];
const STEPS: [number, string][] = [[2500, "до 3 тыс."], [4500, "3–6 тыс."], [8000, "6–10 тыс."], [12000, "больше 10 тыс."]];
const GOAL_PIC: Record<string, string> = { LOSE_WEIGHT: "⚖️", GAIN_MUSCLE: "🏋️", KEEP_FIT: "✨", RECOMP: "🔥", ENDURANCE: "🏃", HEALTH: "❤️" };
const WORK_PIC: Record<string, string> = { SITTING: "💻", STANDING: "🧍", PHYSICAL: "🛠️", NONE: "📚" };
const TIME_PIC: Record<string, string> = { MORNING: "🌅", DAY: "☀️", EVENING: "🌆", ANY: "🔄" };
const PLACE_PIC: Record<string, string> = { HOME: "🏠", GYM: "🏋️", OUTDOOR: "🌳" };
const EXP_PIC: Record<string, string> = { NONE: "🌱", PAUSE: "⏸️", LESS_YEAR: "📅", ONE_THREE: "📈", MORE_THREE: "🏆" };

const FACTS = {
  INFO_YOYO: {
    title: "Почему жёсткие диеты не работают",
    text: "Когда калорий слишком мало, организм начинает экономить энергию, а голод растёт. Вес уходит быстро, но почти всегда возвращается — нередко с запасом. Это и есть «эффект йо-йо».",
    points: ["Плавный дефицит — около 0,5–1 % веса в неделю — даёт результат, который остаётся.", "Поэтому ФитМентор не даст поставить опасно быстрый темп."],
  },
  INFO_MUSCLE: {
    title: "Вес — это ещё не всё",
    text: "Мышцы плотнее жира: килограмм жира занимает примерно на 18 % больше места, чем килограмм мышц.",
    points: ["На тренировках талия может уменьшаться, даже когда вес стоит на месте.", "Поэтому кроме весов полезно следить за обхватом талии и тем, как сидит одежда."],
  },
  INFO_SATIETY: {
    title: "Одинаковые калории — разная сытость",
    text: "Бургер с газировкой и тарелка с курицей, рисом и салатом могут быть одинаковыми по калориям, но насыщают совсем по-разному.",
    points: ["Белок, клетчатка и объём еды дольше держат сытость.", "Сладкие напитки почти не насыщают: калории есть, а сытости нет."],
  },
  INFO_PROTEIN: {
    title: "Белок сохраняет мышцы",
    text: "При похудении организм может терять не только жир, но и мышцы. Достаточно белка и силовые тренировки помогают их сохранить.",
    points: ["Обычно нужно около 1,6–2,2 г белка на килограмм веса в день.", "Хорошие источники: яйца, курица, рыба, творог, бобовые.", "Точную норму для вас рассчитает ИИ."],
  },
} as const;
type FactPage = keyof typeof FACTS;

type Calc = { st: "idle" } | { st: "running" } | { st: "done"; a: ProfileAnalysis } | { st: "error"; message: string };

const healthy = (h: number) => [18.5 * (h / 100) ** 2, 24.9 * (h / 100) ** 2].map(Math.round) as [number, number];
const half = (v: number) => Math.floor(v * 2) / 2;

/** Fixes the term (weeks + start day) so the goal date is stable; with a slider pace the term comes from it. */
function withTerm(p: Profile): Profile {
  const rate = p.paceKgPerWeek;
  const weeks = rate != null && Paces.hasPaces(p) ? Paces.weeksForRate(p, rate) : Paces.weeksOf(p);
  return { ...p, goalWeeks: weeks, goalStartEpochDay: p.goalStartEpochDay ?? epochDay() };
}

/** Sensible starting values for the rulers (the user only adjusts them). */
function prefill(page: Page, p: Profile): Profile {
  if (page === "AGE" && !p.age) return { ...p, age: 30 };
  if (page === "BODY") {
    return {
      ...p,
      heightCm: p.heightCm || (p.sex === "FEMALE" ? 165 : 177),
      weightKg: p.weightKg || (p.sex === "FEMALE" ? 65 : 80),
    };
  }
  if (page === "TARGET") {
    const w = p.weightKg;
    let t = p;
    if (p.targetWeightKg == null && w > 0) {
      const k = p.goal === "LOSE_WEIGHT" ? 0.92 : p.goal === "RECOMP" ? 0.97 : p.goal === "GAIN_MUSCLE" ? 1.05 : 1;
      t = { ...p, targetWeightKg: half(w * k) };
    }
    if (t.paceKgPerWeek == null && Paces.hasPaces(t)) t = { ...t, paceKgPerWeek: Paces.defaultRate(t) };
    return t;
  }
  return p;
}

function pageErrors(page: Page, p: Profile): string[] {
  if (page === "AGE") {
    const e: string[] = [];
    if (!p.name.trim()) e.push("Укажите имя");
    if (!(p.age >= 12 && p.age <= 100)) e.push("Возраст — от 12 до 100 лет");
    return e;
  }
  if (page === "BODY") return Paces.basicErrors(p).filter((e) => /^(Рост|Вес|Обхват)/.test(e));
  if (page === "TARGET") return Paces.goalErrors(p);
  if (page === "TRAINING") return Paces.placeErrors(p);
  return [];
}

/**
 * [edit]: opened from «Профиль» to change the answers — starts at the goal, «Назад» on it closes.
 * [onDone] when the user leaves the norms screen (or opened a backup on the welcome screen).
 */
export function Onboarding({ edit, onDone }: { edit?: boolean; onDone: () => void }) {
  const s = useAppState();
  const saved = useRef(getState());
  const [p, setP] = useState<Profile>(() => {
    const row = saved.current.data.profiles.find((r) => r.id === 1) ?? saved.current.data.profiles[0];
    try {
      return row ? { ...DEFAULT_PROFILE, ...JSON.parse(row.json) } : { ...DEFAULT_PROFILE };
    } catch {
      return { ...DEFAULT_PROFILE };
    }
  });
  const [page, setPage] = useState<Page>(edit ? "GOAL" : "WELCOME");
  const [showErrors, setShowErrors] = useState(false);
  const [calc, setCalc] = useState<Calc>({ st: "idle" });
  const [noAi, setNoAi] = useState(false);
  const [why, setWhy] = useState(false);
  const run = useRef(0);
  const head = useRef<HTMLHeadingElement>(null);
  const provider = parseProvider(s.prefs.ai_provider);
  const keyForm = useKeyForm(s.prefs.ai_provider ? provider : null);
  const backup = useOpenBackup(onDone);

  const pages = ORDER.filter((x) => x !== "TARGET" || Paces.needsTargetWeight(p));
  const qs = QUESTIONS.filter((x) => pages.includes(x));
  const qi = qs.indexOf(page);
  const progress = qi >= 0 ? (qi + 1) / qs.length : ORDER.indexOf(page) > ORDER.indexOf("FOOD") ? 1 : 0;

  const go = (to: Page) => {
    setP((x) => prefill(to, x));
    setPage(to);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => head.current?.focus({ preventScroll: true }), [page]);

  const update = (f: (x: Profile) => Profile) => setP(f);
  const after = useRef<number>();
  /** Single-choice answer: save it, then move on by itself after a short beat. */
  const answerAndNext = (f: (x: Profile) => Profile) => {
    const np = f(p);
    setP(np);
    clearTimeout(after.current);
    after.current = window.setTimeout(() => next(np, page), 260);
  };

  const next = async (cur = p, at = page) => {
    if (pageRef.current !== at) return;
    if (pageErrors(at, cur).length) { setShowErrors(true); return; }
    setShowErrors(false);
    let np = cur;
    if (at === "GOAL" && !Paces.needsTargetWeight(np)) np = { ...np, targetWeightKg: null };
    if (at === "FOOD") {
      np = { ...withTerm(np), habitsAnswered: true };
      setP(np);
      await saveProfile(np, edit ? undefined : null);
      setCalc({ st: "idle" });
      go("CALC");
      return;
    }
    setP(np);
    const list = ORDER.filter((x) => x !== "TARGET" || Paces.needsTargetWeight(np));
    const n = list[list.indexOf(at) + 1];
    if (n) go(n);
  };
  const pageRef = useRef(page);
  pageRef.current = page;

  const back = () => {
    setShowErrors(false);
    clearTimeout(after.current);
    if (edit && page === "GOAL") { onDone(); return; }
    if (page === "NORMS") { go("FORECAST"); return; }
    if (page === "CALC" || page === "FORECAST") {
      run.current++;
      setCalc({ st: "idle" });
      go("FOOD");
      return;
    }
    const n = pages[pages.indexOf(page) - 1];
    if (n) go(n);
  };

  const runAnalysis = async (useAi = !noAi) => {
    const id = ++run.current;
    setCalc({ st: "running" });
    const cur = p;
    try {
      const ai = useAi && (await hasKey(provider));
      const a = ai
        ? await analyzeWithAi({ provider, prefs: getState().prefs }, cur)
        : localAnalysis(cur);
      if (id !== run.current) return;
      await saveProfile(cur, a);
      setCalc({ st: "done", a });
    } catch (e) {
      if (id !== run.current) return;
      setCalc({ st: "error", message: e instanceof AiError ? e.message : "Не получилось связаться с ИИ. Проверьте интернет и попробуйте ещё раз." });
    }
  };
  const useLocal = () => runAnalysis(false);

  useEffect(() => {
    if (page === "CALC" && calc.st === "idle") runAnalysis();
  }, [page, calc.st]);

  const setPace = async (rate: number) => {
    if (calc.st !== "done") return;
    const np = Paces.withRate(p, rate, epochDay());
    const na = Paces.applyRate(calc.a, np, rate);
    setP(np);
    setCalc({ st: "done", a: na });
    await saveProfile(np, na);
  };

  const creep = useCreep(calc.st === "done", () => { if (pageRef.current === "CALC") go("FORECAST"); });

  // ------------------------------------------------------------ frame
  const frame = (o: {
    title: string; sub?: string; next?: string | null; onNext?: () => void; nextEnabled?: boolean; noBack?: boolean; noProgress?: boolean;
    extra?: any; children: any;
  }) => {
    const section = SECTION.get(page);
    const enabled = o.nextEnabled ?? true;
    return (
      <>
        <div class="wiz">
          <div class="wiz-top">
            {o.noBack ? <span style={{ width: 44 }} /> : <button class="round" aria-label={edit && page === "GOAL" ? "Закрыть" : "Назад"} onClick={back}><Icons.Back /></button>}
            {!o.noProgress && <div class="wiz-progress" style={{ flex: 1 }} role="progressbar" aria-label="Анкета" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(2, progress * 100)}%` }} /></div>}
            {!o.noProgress && qi >= 0 && <span class="count">{qi + 1} / {qs.length}</span>}
          </div>
          {section && <div class="wiz-top" style={{ minHeight: 0 }}><span class="section">{section}</span></div>}
          <h1 ref={head} tabIndex={-1} style={{ outline: "none" }}>{o.title}</h1>
          {o.sub && <p class="sub">{o.sub}</p>}
          {o.children}
          {showErrors && <Errors list={pageErrors(page, p)} />}
        </div>
        {(o.next !== null || o.extra) && (
          <div class="wiz-bar">
            <div class="in">
              {o.extra}
              {o.next !== null && (
                <button class="btn wide" disabled={!enabled} onClick={() => enabled && (o.onNext ?? (() => next()))()}>{o.next ?? "Далее"}</button>
              )}
            </div>
          </div>
        )}
        {backup.view}
      </>
    );
  };

  // ------------------------------------------------------------ pages
  switch (page) {
    case "WELCOME":
      return frame({
        title: "Привет! Я ФитМентор", sub: "Персональный тренер и диетолог на базе ИИ", next: "Начать", noBack: true, noProgress: true,
        extra: <button class="btn text wide" onClick={backup.pick}><Icons.Open /> У меня есть резервная копия</button>,
        children: (
          <>
            <div class="art"><WelcomeArt /></div>
            <Feature icon={<Icons.Workouts />} t="План тренировок под вас" h="Дома, в зале или на улице — с вашим инвентарём" />
            <Feature icon={<Icons.Food />} t="Нормы калорий и БЖУ" h="Дефицит под цель и безопасный темп" />
            <Feature icon={<Icons.Sparkle />} t="Разбор с ИИ" h="Успехи, ошибки и что исправить" />
            <p class="note">Анкета займёт около 5 минут: двигайте шкалы, нажимайте на карточки. Всё можно поменять потом в «Профиле».</p>
            <p class="note">Все данные хранятся только на этом устройстве. <button class="btn text" style={{ minHeight: 0, padding: 0, display: "inline" }} onClick={() => setWhy(true)}>Почему это важно</button></p>
            <p class="fine">{DISCLAIMER}</p>
            {why && <Window title="Где хранятся данные" onClose={() => setWhy(false)}><p>{WHY_BACKUP}</p></Window>}
          </>
        ),
      });

    case "API_KEY": {
      const st = keyForm.st;
      const savedKey = !!st.saved && !st.input;
      return frame({
        title: "Выберите ИИ", sub: "Ключ хранится только в этом браузере на вашем устройстве",
        next: !st.provider ? "Далее" : savedKey ? "Далее" : st.checking ? "Проверяю…" : "Проверить и сохранить",
        nextEnabled: !!st.provider && !st.checking && (savedKey || !!st.input),
        onNext: async () => {
          if (savedKey) { await keyForm.useSaved(); setNoAi(false); next(); return; }
          if (await keyForm.verifyAndSave()) { setNoAi(false); next(); }
        },
        extra: <button class="btn text wide" onClick={() => { setNoAi(true); next(); }}>Пока без ИИ — считать по формулам</button>,
        children: <KeyForm form={keyForm} />,
      });
    }

    case "GOAL":
      return frame({
        title: "Какая у вас главная цель?", sub: "Под неё подстроятся тренировки и нормы питания",
        children: O.GOALS.map((g) => (
          <Opt pic={GOAL_PIC[g.id]} label={g.label} hint={g.hint} on={p.goal === g.id}
            onClick={() => answerAndNext((x) => ({ ...x, goal: g.id, paceKgPerWeek: x.goal === g.id ? x.paceKgPerWeek : null, targetWeightKg: x.goal === g.id ? x.targetWeightKg : null }))} />
        )),
      });

    case "SEX":
      return frame({
        title: "Ваш пол", sub: "Нужен, чтобы точно рассчитать обмен веществ",
        children: (
          <div class="tiles">
            <Tile pic="♂" label="Мужской" on={p.sex === "MALE"} onClick={() => answerAndNext((x) => ({ ...x, sex: "MALE" }))} />
            <Tile pic="♀" label="Женский" on={p.sex === "FEMALE"} onClick={() => answerAndNext((x) => ({ ...x, sex: "FEMALE" }))} />
          </div>
        ),
      });

    case "AGE":
      return frame({
        title: "Давайте знакомиться", sub: "Как к вам обращаться и сколько вам лет",
        children: (
          <>
            <div class="field">
              <label for="name">Имя</label>
              <input id="name" autoComplete="given-name" value={p.name} placeholder="Как вас зовут" onInput={(e) => update((x) => ({ ...x, name: (e.target as HTMLInputElement).value }))} />
            </div>
            <Measure label="Возраст" value={p.age || 30} min={12} max={100} step={1} digits={0} unit={yearsWord(p.age || 30)} accent
              onChange={(v) => update((x) => ({ ...x, age: v }))} />
          </>
        ),
      });

    case "BODY": {
      const bmi = p.heightCm > 0 ? p.weightKg / (p.heightCm / 100) ** 2 : 0;
      const [lo, hi] = healthy(p.heightCm);
      const pos = Math.min(100, Math.max(0, ((bmi - 15) / (40 - 15)) * 100));
      return frame({
        title: "Рост и вес", sub: "Двигайте шкалу пальцем — или нажмите на число, чтобы ввести его",
        children: (
          <>
            <Measure label="Рост" value={p.heightCm} min={120} max={230} step={1} digits={0} unit="см" onChange={(v) => update((x) => ({ ...x, heightCm: v }))} />
            <Measure label="Вес" value={p.weightKg} min={30} max={250} step={0.1} unit="кг" accent onChange={(v) => update((x) => ({ ...x, weightKg: v }))} />
            {p.waistCm == null ? (
              <div class="chips"><button class="chip" onClick={() => update((x) => ({ ...x, waistCm: x.sex === "FEMALE" ? 75 : 85 }))}><Icons.Plus style={{ width: 18, height: 18 }} /> Добавить обхват талии (необязательно)</button></div>
            ) : (
              <>
                <Measure label="Обхват талии" value={p.waistCm} min={40} max={200} step={1} digits={0} unit="см" onChange={(v) => update((x) => ({ ...x, waistCm: v }))} />
                <p class="note">На уровне пупка — помогает точнее оценить жир. <button class="btn text" style={{ minHeight: 0, padding: 0 }} onClick={() => update((x) => ({ ...x, waistCm: null }))}>Убрать</button></p>
              </>
            )}
            {bmi > 0 && (
              <div class="panel">
                <div class="row between"><span class="cap">Индекс массы тела</span><b style={{ fontSize: "1.4rem" }}>{ru1(bmi)}</b></div>
                <div class="bmi-band" aria-hidden="true"><i style={{ left: `${pos}%` }} /></div>
                <p class="note">Здоровый вес для роста {p.heightCm} см: {lo}–{hi} кг. ИМТ не учитывает мышцы, поэтому у спортсменов бывает завышен.</p>
              </div>
            )}
          </>
        ),
      });
    }

    case "TARGET": {
      const target = p.targetWeightKg ?? p.weightKg;
      const d = target - p.weightKg;
      const errs = Paces.goalErrors(p);
      return frame({
        title: p.goal === "RECOMP" ? "На каком весе хотите рельеф?" : p.goal === "GAIN_MUSCLE" ? "Какой вес хотите набрать?" : "Какой вес — ваша цель?",
        sub: `Сейчас ${ru1(p.weightKg)} кг`,
        children: (
          <>
            <Measure label="Желаемый вес" value={target} min={30} max={250} step={0.1} unit="кг" accent
              side={Math.abs(d) >= 0.05 ? <span class="diff">{d > 0 ? "+" : "−"}{ru1(Math.abs(d))} кг</span> : undefined}
              onChange={(v) => update((x) => {
                const n = { ...x, targetWeightKg: v };
                return n.paceKgPerWeek != null && Paces.hasPaces(n) ? { ...n, paceKgPerWeek: Math.min(n.paceKgPerWeek, Paces.maxRate(n)) } : n;
              })} />
            <TargetCheck p={p} target={target} />
            {errs.length === 0 && Paces.hasPaces(p) && (
              <PaceSliderLive p={p} onChange={(r) => update((x) => Paces.withRate(x, r, epochDay()))} />
            )}
          </>
        ),
      });
    }

    case "INFO_YOYO": case "INFO_MUSCLE": case "INFO_SATIETY": case "INFO_PROTEIN": {
      const f = FACTS[page as FactPage];
      return frame({
        title: f.title, next: "Понятно",
        children: (
          <>
            <div class="art"><FactArt page={page as FactPage} /></div>
            <p style={{ fontSize: "1.08rem", lineHeight: 1.5, margin: 0 }}>{f.text}</p>
            <ul class="bullets">{f.points.map((x) => <li>{x}</li>)}</ul>
          </>
        ),
      });
    }

    case "ACTIVITY":
      return frame({
        title: "Ваш обычный день", sub: "Это нужно, чтобы понять, сколько вы тратите калорий без тренировок",
        children: (
          <>
            <Q>Работа</Q>
            <div class="tiles">{O.WORK_TYPE.map((w) => <Tile compact pic={WORK_PIC[w.id]} label={w.label} on={p.workType === w.id} onClick={() => update((x) => ({ ...x, workType: w.id }))} />)}</div>
            <Q>Активность в целом</Q>
            {O.ACTIVITY.map((a, i) => <Opt level={[i + 1, 5]} label={a.label} hint={a.hint} on={p.activity === a.id} onClick={() => update((x) => ({ ...x, activity: a.id }))} />)}
            <Q hint="Можно посмотреть в Mi Fitness или «Здоровье» на iPhone">Сколько шагов в день</Q>
            <Chips<number> items={[...STEPS.map(([id, label]) => ({ id, label })), { id: -1, label: "не знаю" }]}
              isOn={(id) => (id === -1 ? p.dailySteps == null : p.dailySteps === id)}
              onTap={(id) => update((x) => ({ ...x, dailySteps: id === -1 ? null : id }))} />
          </>
        ),
      });

    case "SLEEP":
      return frame({
        title: "Сон и самочувствие", sub: "Недосып и стресс мешают худеть и восстанавливаться — ИИ учтёт это",
        children: (
          <>
            <Measure label="Сколько спите" value={p.sleepHours} min={4} max={12} step={0.5} unit="ч" onChange={(v) => update((x) => ({ ...x, sleepHours: v }))} />
            <Q>Как спите</Q>
            <Chips items={O.SLEEP_QUALITY} isOn={(id) => p.sleepQuality === id} onTap={(id) => update((x) => ({ ...x, sleepQuality: id }))} />
            <Q hint={STRESS[Math.min(4, Math.max(0, p.stressLevel - 1))]}>Уровень стресса</Q>
            <div class="numrow" role="group" aria-label="Уровень стресса">
              {STRESS.map((t, i) => (
                <button class={p.stressLevel === i + 1 ? "on" : ""} aria-pressed={p.stressLevel === i + 1} aria-label={t} style={{ height: 60 }}
                  onClick={() => update((x) => ({ ...x, stressLevel: i + 1 }))}><Lvl n={i + 1} of={5} /></button>
              ))}
            </div>
            <Q>Курение</Q>
            <div class="tiles">
              <Tile compact pic="🚭" label="Не курю" on={!p.smoking} onClick={() => update((x) => ({ ...x, smoking: false }))} />
              <Tile compact pic="🚬" label="Курю" on={p.smoking} onClick={() => update((x) => ({ ...x, smoking: true }))} />
            </div>
            <Q>Алкоголь</Q>
            <Chips items={O.ALCOHOL} isOn={(id) => p.alcohol === id} onTap={(id) => update((x) => ({ ...x, alcohol: id }))} />
          </>
        ),
      });

    case "HABITS_PAST":
      return frame({
        title: "Что мешало вам раньше?", sub: "Можно выбрать несколько. ИИ будет учитывать это в советах",
        children: (
          <>
            <Chips items={O.OBSTACLE} isOn={(id) => p.obstacles.includes(id)} onTap={(id) => update((x) => ({ ...x, obstacles: toggle(x.obstacles, id) }))} />
            <Q>Как часто бывает, что переедаете?</Q>
            {O.OVEREATING.map((o) => <Opt pic={o.emoji} label={o.label} on={p.overeating === o.id} onClick={() => update((x) => ({ ...x, overeating: o.id }))} />)}
          </>
        ),
      });

    case "HABITS_SNACKS":
      return frame({
        title: "Тяга к еде и перекусы", sub: "Честные ответы помогут ИИ подсказать, как с этим справиться",
        children: (
          <>
            <Q>Когда сильнее всего тянет поесть?</Q>
            <Chips items={O.CRAVING_TIME} isOn={(id) => p.cravingTime === id} onTap={(id) => update((x) => ({ ...x, cravingTime: id }))} />
            <Q hint="Можно выбрать несколько">Из-за чего бывают перекусы?</Q>
            <Chips items={O.SNACK_TRIGGER} isOn={(id) => p.snackTriggers.includes(id)} onTap={(id) => update((x) => ({ ...x, snackTriggers: toggle(x.snackTriggers, id) }))} />
          </>
        ),
      });

    case "HABITS_FOOD":
      return frame({
        title: "Ваши пищевые привычки", sub: "Отметьте всё, что про вас — без оценок",
        children: (
          <>
            <Chips items={O.FOOD_HABIT} isOn={(id) => p.foodHabits.includes(id)} onTap={(id) => update((x) => ({ ...x, foodHabits: toggle(x.foodHabits, id) }))} />
            <Q hint="С этого ИИ и начнёт">Что хотите изменить в первую очередь?</Q>
            <Chips items={O.CHANGE_WISH} isOn={(id) => p.changeWishes.includes(id)} onTap={(id) => update((x) => ({ ...x, changeWishes: toggle(x.changeWishes, id) }))} />
          </>
        ),
      });

    case "HEALTH":
      return <HealthPage frame={frame} p={p} update={update} answerAndNext={answerAndNext} />;

    case "FITNESS":
      return frame({
        title: "Ваша подготовка", sub: "Чтобы первые тренировки были не слишком лёгкими и не слишком тяжёлыми",
        children: (
          <>
            {O.FITNESS_LEVEL.map((l, i) => <Opt level={[i + 1, 3]} label={l.label} hint={l.hint} on={p.fitnessLevel === l.id} onClick={() => update((x) => ({ ...x, fitnessLevel: l.id }))} />)}
            <Q>Опыт тренировок</Q>
            <Chips items={O.EXPERIENCE.map((e) => ({ ...e, emoji: EXP_PIC[e.id] }))} isOn={(id) => p.experience === id} onTap={(id) => update((x) => ({ ...x, experience: id }))} />
            <Q hint="Если не знаете — оставьте «—»">Сколько раз подряд можете?</Q>
            <div class="tiles">
              <Counter label="Отжимания" value={p.pushUps} max={150} onChange={(v) => update((x) => ({ ...x, pushUps: v }))} />
              <Counter label="Подтягивания" value={p.pullUps} max={60} onChange={(v) => update((x) => ({ ...x, pullUps: v }))} />
            </div>
            <TextArea label="Чем занимаетесь сейчас (необязательно)" value={p.currentSports} placeholder="Например: бег 2 раза в неделю, футбол"
              onChange={(v) => update((x) => ({ ...x, currentSports: v }))} />
          </>
        ),
      });

    case "TRAINING":
      return frame({
        title: "Как будете тренироваться", sub: "План подстроится под ваше время и место",
        children: (
          <>
            <Q>Сколько раз в неделю</Q>
            <NumRow from={1} to={7} value={p.trainingDaysPerWeek} label="Тренировок в неделю" onChange={(v) => update((x) => ({ ...x, trainingDaysPerWeek: v }))} />
            <Q>Сколько минут на тренировку</Q>
            <Chips<number> items={[20, 30, 45, 60, 75, 90, 120].map((m) => ({ id: m, label: `${m} мин` }))} isOn={(m) => p.sessionMinutes === m}
              onTap={(m) => update((x) => ({ ...x, sessionMinutes: m }))} />
            <Q>Когда удобнее</Q>
            <Chips items={O.TRAINING_TIME.map((t) => ({ ...t, emoji: TIME_PIC[t.id] }))} isOn={(id) => p.trainingTime === id} onTap={(id) => update((x) => ({ ...x, trainingTime: id }))} />
            <Q hint="Можно выбрать несколько">Где</Q>
            <div class="tiles three">
              {O.LOCATION.map((l) => <Tile compact pic={PLACE_PIC[l.id]} label={l.label} on={p.locations.includes(l.id)} onClick={() => update((x) => ({ ...x, locations: toggle(x.locations, l.id) }))} />)}
            </div>
            {p.locations.includes("GYM") && <p class="note">В зале ИИ будет считать, что доступны стандартные тренажёры, штанги и гантели.</p>}
            <Q hint="На что сделать упор — можно несколько или ничего">Целевые мышцы</Q>
            <Chips items={O.MUSCLES} isOn={(id) => p.focusMuscles.includes(id)} onTap={(id) => update((x) => ({ ...x, focusMuscles: toggle(x.focusMuscles, id) }))} />
            {(p.locations.includes("HOME") || p.locations.includes("OUTDOOR")) && (
              <>
                <Q hint="Для домашних и уличных тренировок">Какой инвентарь у вас есть</Q>
                <Chips items={O.EQUIPMENT} isOn={(id) => p.equipment.includes(id)} onTap={(id) => update((x) => ({ ...x, equipment: toggle(x.equipment, id) }))} />
                <TextArea label="Другой инвентарь" value={p.otherEquipment} placeholder="Например: гантели до 10 кг, утяжелители 2 кг"
                  onChange={(v) => update((x) => ({ ...x, otherEquipment: v }))} />
              </>
            )}
          </>
        ),
      });

    case "FOOD": {
      const base = Paces.hasPaces(p) ? Paces.custom(p, Paces.defaultRate(p)).dailyCalories : dailyCalories(p);
      return frame({
        title: "Питание", sub: "Последний шаг — дальше ИИ составит ваш план", next: edit ? "Пересчитать мой план" : "Рассчитать мой план",
        children: (
          <>
            <Q>Сколько раз в день едите</Q>
            <NumRow from={2} to={6} value={p.mealsPerDay} label="Приёмов пищи в день" onChange={(v) => update((x) => ({ ...x, mealsPerDay: v }))} />
            <Q>Тип питания</Q>
            <Chips items={O.DIET_TYPE} isOn={(id) => p.dietType === id} onTap={(id) => update((x) => ({ ...x, dietType: id }))} />
            <TextArea label="Аллергии и непереносимость" value={p.allergies} placeholder="Например: лактоза, орехи" onChange={(v) => update((x) => ({ ...x, allergies: v }))} />
            <TextArea label="Что не едите или не любите" value={p.dislikedFoods} placeholder="Например: рыба, брокколи" onChange={(v) => update((x) => ({ ...x, dislikedFoods: v }))} />
            <WorkoutKcalChoice p={p} base={base} onChange={(np) => setP(np)} />
          </>
        ),
      });
    }

    case "CALC": {
      const err = calc.st === "error";
      return frame({
        title: err ? "Не получилось рассчитать" : "Составляю ваш план",
        sub: err ? undefined : noAi ? "Считаю по формулам" : "Обычно это занимает до минуты",
        next: err ? "Повторить" : null, onNext: () => runAnalysis(), noProgress: true,
        extra: err ? <button class="btn secondary wide" onClick={useLocal}>Рассчитать по формулам, без ИИ</button> : undefined,
        children: err ? <Errors list={[calc.message]} /> : <AnalysisRing progress={creep} />,
      });
    }

    case "FORECAST": {
      const a = calc.st === "done" ? calc.a : null;
      const f = buildForecast(p, a);
      return frame({
        title: f ? "Ваш прогноз" : "Что вас ждёт",
        sub: f ? `Если держать темп, ${longRuDate(f.goalDate)} вы будете весить ${ru1(p.targetWeightKg ?? p.weightKg)} кг` : "Так обычно идёт путь при регулярных тренировках и норме питания",
        next: "Мои нормы", noProgress: true, onNext: () => go("NORMS"),
        children: (
          <>
            {f && <ForecastChart f={f} />}
            {f && <ForecastTimeline f={f} />}
            {f && <p class="note">Прогноз по формуле. Вес колеблется день ото дня на 0,5–1 кг — смотрите на тренд, а не на одно взвешивание.</p>}
            <Milestones goal={p.goal} />
          </>
        ),
      });
    }

    case "NORMS": {
      const canAi = !!s.prefs.ai_provider;
      return frame({
        title: "Ваши нормы", sub: "Их можно поменять в любой момент в «Профиле»", next: edit ? "Готово" : "Перейти в приложение", noProgress: true, onNext: onDone,
        children: (
          <>
            {calc.st === "done" && <NormsView a={calc.a} p={p} onRate={setPace} />}
            {calc.st === "done" && canAi && (
              <button class="btn secondary wide" onClick={() => { setNoAi(false); setCalc({ st: "idle" }); go("CALC"); }}>
                <Icons.Sparkle /> Пересчитать с ИИ ({TITLE[provider]})
              </button>
            )}
            {calc.st === "error" && <><Errors list={[calc.message]} /><button class="btn secondary wide" onClick={useLocal}>Рассчитать по формулам, без ИИ</button></>}
            {calc.st === "running" && <AnalysisRing progress={0.5} />}
          </>
        ),
      });
    }
  }
}

function HealthPage({ frame, p, update, answerAndNext }: { frame: (o: any) => any; p: Profile; update: (f: (x: Profile) => Profile) => void; answerAndNext: (f: (x: Profile) => Profile) => void }) {
  const [limits, setLimits] = useState(!!(p.injuries.trim() || p.diseases.trim() || p.medications.trim()));
  return frame({
    title: "Есть ли ограничения по здоровью?", sub: "Травмы, болезни, лекарства — чтобы ИИ не дал упражнений, которые могут навредить",
    children: (
      <>
        <div class="tiles">
          <Tile pic="🛡️" label="Всё в порядке" on={!limits} onClick={() => { setLimits(false); answerAndNext((x) => ({ ...x, injuries: "", diseases: "", medications: "" })); }} />
          <Tile pic="🩹" label="Есть ограничения" on={limits} onClick={() => setLimits(true)} />
        </div>
        {limits && (
          <>
            <TextArea label="Травмы и боли" value={p.injuries} placeholder="Например: болит колено при приседаниях, грыжа L5" onChange={(v) => update((x) => ({ ...x, injuries: v }))} />
            <TextArea label="Хронические болезни" value={p.diseases} placeholder="Например: гипертония, диабет 2 типа, астма" onChange={(v) => update((x) => ({ ...x, diseases: v }))} />
            <TextArea label="Принимаемые лекарства" value={p.medications} onChange={(v) => update((x) => ({ ...x, medications: v }))} />
            <p class="note">ФитМентор — помощник, а не врач. При болезнях обсудите нагрузки с врачом.</p>
          </>
        )}
      </>
    ),
  });
}

/** Target page slider: the profile pace is the value (it is stored right away). */
function PaceSliderLive({ p, onChange }: { p: Profile; onChange: (r: number) => void }) {
  return <PaceSlider p={p} rate={Paces.defaultRate(p)} onChange={onChange} />;
}

function TargetCheck({ p, target }: { p: Profile; target: number }) {
  const errors = Paces.goalErrors(p);
  const [lo, hi] = healthy(p.heightCm);
  const bmi = p.heightCm > 0 ? target / (p.heightCm / 100) ** 2 : 0;
  const [cls, Icon, text] = errors.length
    ? ["bad", Icons.Info, errors[0]]
    : bmi < 18.5
      ? ["bad", Icons.Info, `Это ниже здорового веса для вашего роста (ИМТ ${ru1(bmi)}). Здоровый диапазон — ${lo}–${hi} кг.`]
      : bmi < 25
        ? ["ok", Icons.Check, `Отличная цель: это здоровый вес для вашего роста (${lo}–${hi} кг).`]
        : ["warn", Icons.Target, `Хороший первый шаг. Здоровый вес для вашего роста — ${lo}–${hi} кг; к нему можно идти поэтапно.`];
  return <div class={`check ${cls}`} role="status"><Icon />{text}</div>;
}

function Feature({ icon, t, h }: { icon: any; t: string; h: string }) {
  return <div class="feature"><span class="ic">{icon}</span><div><b>{t}</b><span>{h}</span></div></div>;
}

function yearsWord(n: number) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? "год" : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? "года" : "лет";
}

/** The app's main instrument as the first thing one sees: the arc with the «sun» on the good side. */
function WelcomeArt() {
  const cx = 170, cy = 168, r = 120;
  const at = (t: number, rr: number) => [cx + rr * Math.cos(Math.PI * (1 + t)), cy + rr * Math.sin(Math.PI * (1 + t))];
  const k = 0.79;
  const [sx, sy] = at(k, r);
  const [ax, ay] = at(0.5, r);
  return (
    <svg viewBox="0 0 340 190" aria-hidden="true">
      <defs>
        <radialGradient id="sun"><stop offset="0" stop-color="#FFD27A" stop-opacity="0.9" /><stop offset="1" stop-color="#FFD27A" stop-opacity="0" /></radialGradient>
      </defs>
      {Array.from({ length: 25 }, (_, i) => {
        const major = i % 3 === 0;
        const [x1, y1] = at(i / 24, r * (major ? 0.82 : 0.86));
        const [x2, y2] = at(i / 24, r * 0.9);
        return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--text2)" stroke-opacity={major ? 0.7 : 0.3} stroke-width="2" stroke-linecap="round" />;
      })}
      <path d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`} fill="none" stroke="var(--track)" stroke-width="11" stroke-linecap="round" />
      <path d={`M${ax},${ay} A${r},${r} 0 0 1 ${sx},${sy}`} fill="none" stroke="var(--positive, var(--accent))" stroke-width="11" stroke-linecap="round" />
      <circle cx={sx} cy={sy} r="34" fill="url(#sun)" />
      <circle cx={sx} cy={sy} r="12" fill="#FFFDF8" stroke="var(--positive, var(--accent))" stroke-width="3" />
      <g transform={`translate(${cx} ${cy - 46})`} stroke="var(--text)" stroke-width="4" stroke-linecap="round" fill="none">
        <line x1="-16" y1="0" x2="16" y2="0" />
        <rect x="-26" y="-17" width="10" height="34" rx="4" />
        <rect x="16" y="-17" width="10" height="34" rx="4" />
        <line x1="-33" y1="-8" x2="-33" y2="8" />
        <line x1="33" y1="-8" x2="33" y2="8" />
      </g>
    </svg>
  );
}

/** Drawn illustrations for the «Полезно знать» pages (no people). */
function FactArt({ page }: { page: FactPage }) {
  if (page === "INFO_YOYO") {
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Вес при жёсткой диете возвращается, при плавном дефиците — уходит и остаётся">
        <line x1="20" y1="140" x2="320" y2="140" stroke="var(--separator)" />
        <path d="M20,40 C60,40 70,110 110,112 C150,114 160,30 200,34 C240,38 250,104 280,104 C300,104 310,40 320,30" fill="none" stroke="var(--danger)" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round" />
        <path d="M20,40 C110,48 200,92 320,110" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" />
        <text x="200" y="22" font-size="13" fill="var(--danger)" font-weight="600">жёсткая диета</text>
        <text x="200" y="132" font-size="13" fill="var(--accent)" font-weight="600">плавный дефицит</text>
        <text x="20" y="160" font-size="11" fill="var(--text3)">старт</text>
        <text x="320" y="160" font-size="11" fill="var(--text3)" text-anchor="end">через полгода</text>
      </svg>
    );
  }
  if (page === "INFO_MUSCLE") {
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Килограмм жира занимает больше места, чем килограмм мышц">
        <rect x="46" y="30" width="104" height="104" rx="22" fill="#F2C46B" opacity="0.85" />
        <rect x="206" y="48" width="86" height="86" rx="18" fill="#D9705F" opacity="0.85" />
        <text x="98" y="88" text-anchor="middle" font-size="16" font-weight="700" fill="#3A2A10">1 кг</text>
        <text x="249" y="97" text-anchor="middle" font-size="16" font-weight="700" fill="#FFFFFF">1 кг</text>
        <text x="98" y="158" text-anchor="middle" font-size="14" fill="var(--text)" font-weight="600">жир</text>
        <text x="249" y="158" text-anchor="middle" font-size="14" fill="var(--text)" font-weight="600">мышцы</text>
      </svg>
    );
  }
  if (page === "INFO_SATIETY") {
    const bar = (x: number, h: number, c: string) => <rect x={x} y={140 - h} width="34" height={h} rx="8" fill={c} />;
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Одинаковые калории, но тарелка с белком и овощами насыщает дольше">
        <text x="85" y="22" text-anchor="middle" font-size="28">🍔🥤</text>
        <text x="255" y="22" text-anchor="middle" font-size="28">🍗🥗</text>
        {bar(48, 80, "var(--kcal)")}{bar(88, 26, "var(--accent)")}
        {bar(218, 80, "var(--kcal)")}{bar(258, 86, "var(--accent)")}
        <line x1="20" y1="140" x2="320" y2="140" stroke="var(--separator)" />
        <text x="85" y="160" text-anchor="middle" font-size="12" fill="var(--text2)">калории · сытость</text>
        <text x="255" y="160" text-anchor="middle" font-size="12" fill="var(--text2)">калории · сытость</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 340 150" role="img" aria-label="Источники белка: яйца, курица, рыба, творог, бобовые">
      {["🥚", "🍗", "🐟", "🧀", "🫘"].map((e, i) => <text x={38 + i * 66} y="80" text-anchor="middle" font-size="40">{e}</text>)}
      <text x="170" y="130" text-anchor="middle" font-size="15" font-weight="650" fill="var(--text)">1,6–2,2 г белка на кг веса</text>
    </svg>
  );
}
