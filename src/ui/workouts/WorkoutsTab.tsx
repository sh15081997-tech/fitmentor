// «Тренировки» (ui/workouts/WorkoutsTab.kt): plan setup, the AI writing the plan, and the overview —
// today, this week, the streak; other screens are opened from here.
import { useEffect, useState } from "preact/hooks";
import { parseProvider } from "../../ai/providers";
import { weeksOf } from "../../calc/paces";
import { STOP_SIGNS, isPregnant, planFor, planUnsafe, planWeeks, stateLabel } from "../../calc/women";
import { dateOf, epochDay, shortDate } from "../../dates";
import { plural } from "../../format";
import type { Profile, WorkoutPlan } from "../../model";
import { EQUIPMENT, FITNESS_LEVEL, GOALS, LOCATION, labelOf } from "../../options";
import { getState, planOf, profileOf, useAppState } from "../../store";
import { useCatalog, workoutMuscles, muscleShort, type Catalog, type Muscle } from "../../workouts/catalog";
import { workoutZones, zoneName } from "../../workouts/zones";
import { keepScreenOn } from "../../workouts/feedback";
import {
  DAY_FULL, DAY_SHORT, clock, dayOf, defaultDays, isFinished, mondayOf, nextWorkoutDay, phaseIndexForWeek, totalWeeks, weekDays, weekOf,
  weekday, workoutStreak, type ScheduledDay, type WorkoutStreak,
} from "../../workouts/schedule";
import { ErrorCard, Page, Spinner } from "../food/parts";
import { AI_QUICKS } from "../../ai/advisor";
import { AskAiChips } from "../advisor/Advisor";
import { Icons } from "../icons";
import { Window } from "../kit";
import { weeksText } from "../Norms";
import { Celebration } from "./Celebrate";
import { FullPlanScreen, HistoryScreen, WorkoutDetailScreen } from "./PlanScreens";
import { SessionScreen } from "./Session";
import { WeeklyScreen } from "./Weekly";
import { LibraryScreen } from "./Library";
import { RecoveryRow } from "../Recovery";
import { BodyFigure, FocusMusclesGrid, ProgressRing, isWoman } from "./Visuals";
import { useWvm } from "./vm";
import "./workouts.css";

export function WorkoutsTab() {
  const s = useAppState();
  const vm = useWvm();
  useEffect(() => { void vm.init(); }, []);
  const plan = planOf(s);
  if (!vm.loaded) return <div class="screen"><Spinner /></div>;

  const r = vm.route;
  // Pregnant or just gave birth, and the plan was made before that: it can't be opened or trained by.
  const unsafe = planUnsafe(profileOf(s), plan);
  if (unsafe && (r.name === "full" || r.name === "detail" || r.name === "session" || r.name === "weekly")) return <UnsafePlan />;
  switch (r.name) {
    case "library": return <LibraryScreen />;
    case "setup": return <PlanSetupScreen canCancel={plan != null} />;
    case "full": if (plan) return <FullPlanScreen plan={plan} />; break;
    case "detail": return <WorkoutDetailScreen route={r} />;
    case "session": return <SessionScreen />;
    case "history": return <HistoryScreen />;
    case "weekly": return <WeeklyScreen />;
    case "celebrate": return <Celebration summary={vm.lastFinished} onDone={() => vm.go({ name: "overview" })} />;
  }
  if (vm.gen.kind === "running") return <GeneratingView chars={vm.gen.chars} startedAt={vm.gen.startedAt} />;
  if (!plan) return <PlanSetupScreen canCancel={false} />;
  if (unsafe) return <UnsafePlan />;
  return <OverviewScreen plan={plan} />;
}

function UnsafePlan() {
  const vm = useWvm();
  const p = profileOf(useAppState());
  return (
    <div class="screen">
      <header class="screen-head"><h1>Тренировки</h1></header>
      <section class="card warn-card">
        <h2>Прежний план сейчас не подходит</h2>
        <p class="body">{p && isPregnant(p) ? "Он составлен до беременности, и в нём могут быть опасные упражнения." : "Он составлен до родов, а телу сейчас нужно бережное восстановление."} Составьте новый: ФитМентор оставит только подходящие упражнения.</p>
        <div class="actions"><button class="btn" onClick={() => vm.go({ name: "setup" })}><Icons.Sparkle /> Составить новый план</button></div>
      </section>
      <RecoveryRow />
      <button class="card row-card" onClick={() => vm.go({ name: "library" })}>
        <span class="badge-ico"><Icons.Workouts /></span>
        <span class="grow"><b>Упражнения</b><small>Что можно делать сейчас, с рисунками</small></span><Icons.ChevronRight class="chev" />
      </button>
      <button class="card row-card" onClick={() => vm.go({ name: "history" })}>
        <span class="badge-ico"><Icons.History /></span><span class="grow"><b>История тренировок</b></span><Icons.ChevronRight class="chev" />
      </button>
    </div>
  );
}

/** Before a plan in pregnancy or after birth: has the doctor allowed it? */
function DoctorQuestion({ p, ok, onChange }: { p: Profile; ok: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <section class="card warn-card">
      <h2>Врач разрешил вам тренироваться?</h2>
      <p class="body">{stateLabel(p)}. {isPregnant(p) ? "Обычно умеренная нагрузка полезна, но бывают запреты, о которых знает только врач." : "Обычно можно начинать после осмотра врача, после кесарева сечения — позже."}</p>
      <div class="chips doctor">
        <button class={`chip${ok === true ? " on" : ""}`} aria-pressed={ok === true} onClick={() => onChange(true)}>Да, разрешил</button>
        <button class={`chip${ok === false ? " on" : ""}`} aria-pressed={ok === false} onClick={() => onChange(false)}>Нет или не спрашивала</button>
      </div>
      {ok === false && <p class="body"><b>Пока план составлять рано.</b> Спросите врача на ближайшем приёме, а сейчас подойдут спокойные прогулки, если их не запрещали{isPregnant(p) ? "" : ", и первая ступень восстановления после родов"}.</p>}
      {ok && <p class="small">{STOP_SIGNS}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- setup & generation

function KeyValue({ k, v }: { k: string; v: string }) {
  return <div class="kv"><span>{k}</span><b>{v}</b></div>;
}

const equipmentShort = (p: Profile) =>
  [...p.equipment.map((e) => labelOf(EQUIPMENT, e)), ...(p.otherEquipment.trim() ? [p.otherEquipment.trim()] : [])].join(", ") || "нет";

function PlanSetupScreen({ canCancel }: { canCancel: boolean }) {
  const s = useAppState();
  const vm = useWvm();
  const p = profileOf(s)!;
  const plan = planOf(s);
  const [days, setDays] = useState<number[]>(() => (plan?.trainingDays?.length ? plan.trainingDays : defaultDays(p.trainingDaysPerWeek)));
  const [wishes, setWishes] = useState("");
  const [focus, setFocus] = useState<string[]>(p.focusMuscles ?? []);
  const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  const special = planFor(p) !== "NONE";
  const woman = p.sex === "FEMALE";
  const [doctor, setDoctor] = useState<boolean | null>(null);
  const toggleDay = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);

  return (
    <Page title={plan ? "Новый план" : "План тренировок"} onBack={canCancel ? () => vm.go({ name: "overview" }) : undefined}>
      {vm.gen.kind === "error" && <ErrorCard message={vm.gen.message} onDismiss={() => vm.clearGenError()} />}
      <section class="card">
        <h2>ИИ учтёт</h2>
        <KeyValue k="Цель" v={`${labelOf(GOALS, p.goal)}, ${weeksText(planWeeks(p, weeksOf(p)))}`} />
        {stateLabel(p) && <KeyValue k="Состояние" v={stateLabel(p)} />}
        <KeyValue k="Уровень" v={labelOf(FITNESS_LEVEL, p.fitnessLevel)} />
        <KeyValue k="Где" v={p.locations.map((l) => labelOf(LOCATION, l)).join(", ")} />
        <KeyValue k="Инвентарь" v={equipmentShort(p)} />
        <KeyValue k="Тренировка" v={`около ${p.sessionMinutes} мин`} />
        {p.injuries.trim() && <KeyValue k="Травмы" v={p.injuries} />}
        <p class="small">Что-то изменилось? Поправьте анкету во вкладке «Профиль».</p>
      </section>

      {!plan && <RecoveryRow />}
      {special && <DoctorQuestion p={p} ok={doctor} onChange={setDoctor} />}

      <div class="field-title"><b>Дни тренировок</b><span>В анкете указано {p.trainingDaysPerWeek} раз(а) в неделю</span></div>
      <div class="day-pills">
        {DAY_SHORT.map((d, i) => <button class={`chip${days.includes(i + 1) ? " on" : ""}`} aria-pressed={days.includes(i + 1)} onClick={() => toggleDay(i + 1)}>{d}</button>)}
      </div>
      <div class="field-title"><b>{woman ? "Зоны внимания" : "Целевые мышцы"}</b><span>На что сделать упор (необязательно)</span></div>
      <FocusMusclesGrid selected={focus} onChange={setFocus} />
      <label class="field">
        <span class="lbl">Пожелания к плану (необязательно)</span>
        <textarea value={wishes} placeholder="Например: больше упражнений на пресс, бег по субботам" onInput={(e) => setWishes((e.target as HTMLTextAreaElement).value)} />
      </label>

      <section class="card soft">
        {provider ? (
          <>
            <p class="body">План составит модель, выбранная в разделе «Профиль → ИИ» (для Claude по умолчанию — Opus 5.5).</p>
            <p>Примерная стоимость: $0,3–0,8. Это займёт 2–5 минут.</p>
          </>
        ) : (
          <p class="body">Чтобы ИИ составил план, подключите его в разделе «Профиль → ИИ» — вставьте свой ключ.</p>
        )}
        {plan && <p><b>Текущий план будет заменён. История тренировок сохранится.</b></p>}
      </section>
      <button class="btn wide" disabled={!days.length || !provider || (special && !doctor)} onClick={() => void vm.generate(days, wishes, focus, doctor === true)}>
        <Icons.Sparkle /> Создать план
      </button>
    </Page>
  );
}

function GeneratingView({ chars, startedAt }: { chars: number; startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    keepScreenOn(true);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); keepScreenOn(false); };
  }, []);
  return (
    <div class="screen gen-view">
      <span class="spinner big" aria-hidden="true" />
      <h2>ИИ составляет ваш план…</h2>
      <p>{chars === 0 ? "Продумывает программу" : `Пишет план: получено ${chars} знаков`} · {clock((now - startedAt) / 1000)}</p>
      <p class="muted small">Обычно это 2–5 минут. Можно переключать вкладки, но не закрывайте приложение и не блокируйте экран — иначе запрос может прерваться.</p>
    </div>
  );
}

// ---------------------------------------------------------------- overview

function OverviewScreen({ plan }: { plan: WorkoutPlan }) {
  const s = useAppState();
  const vm = useWvm();
  const cat = useCatalog();
  const today = epochDay();
  const doneDays = new Set(s.data.workoutLogs.map((l) => l.epochDay));
  const week = weekOf(plan, today);
  const pi = phaseIndexForWeek(plan, week);
  const finished = isFinished(plan, today);
  const weeks = totalWeeks(plan);
  const [streakOpen, setStreakOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const streak = workoutStreak(plan, doneDays, today);
  const p = profileOf(s);
  const todayDay = dayOf(plan, today);
  const shown = today + shift * 7;
  const days = weekDays(plan, shown);
  const openDay = (d: ScheduledDay) => {
    const ref = d.workouts[0];
    vm.go({ name: "detail", pi: ref.phaseIndex, wi: ref.workoutIndex, day: d.day });
  };

  return (
    <div class="screen">
      <header class="screen-head head-actions">
        <div class="grow"><h1>Тренировки</h1></div>
        <button class={`streak water${streak.weeks > 0 ? " on" : ""}`} onClick={() => setStreakOpen(true)} aria-label={`Серия тренировок: ${streak.weeks} нед.`}>
          <Icons.Flame /> {streak.weeks} нед.
        </button>
      </header>

      {vm.gen.kind === "error" && <ErrorCard message={vm.gen.message} onDismiss={() => vm.clearGenError()} />}

      {vm.active && (
        <button class="card soft row-card" onClick={() => vm.go({ name: "session" })}>
          <span class="badge-ico"><Icons.Play /></span>
          <span class="grow"><b>Тренировка не завершена</b><small>{vm.workoutAt(vm.active.phaseIndex, vm.active.workoutIndex)?.title ?? "Тренировка"}</small></span>
          <span class="accent-label">Продолжить</span>
        </button>
      )}

      <button class="card row-card" onClick={() => vm.go({ name: "full" })}>
        <ProgressRing progress={finished ? 1 : week / Math.max(1, weeks)} size={78} stroke={9}>
          <b class="ring-num">{finished ? "✓" : week}</b>
          {!finished && <small>из {weeks}</small>}
        </ProgressRing>
        <span class="grow">
          <b>{plan.title}</b>
          {finished ? <small>Программа завершена! Составьте новый план.</small> : pi != null && (
            <>
              <span class="accent-line">Фаза {pi + 1} из {plan.phases.length} · {plan.phases[pi].name}</span>
              <small>{plan.phases[pi].focus}</small>
            </>
          )}
        </span>
        <Icons.ChevronRight class="chev" />
      </button>

      {p && p.updatedAt > (plan.profileUpdatedAt ?? 0) && (
        <section class="card warn-card">
          <p class="body">Анкета изменилась после составления плана. Перестройте план, чтобы ИИ это учёл.</p>
          <div class="actions"><button class="btn secondary warn" onClick={() => vm.go({ name: "setup" })}><Icons.Refresh /> Перестроить план</button></div>
        </section>
      )}

      {todayDay.workouts.length === 0 ? (
        <RestCard plan={plan} today={today} doneDays={doneDays} />
      ) : todayDay.workouts.map((ref) => (
        <TodayWorkoutCard title={ref.workout.title} done={doneDays.has(today)}
          details={`Сегодня, ${ref.workout.durationMin} мин, ${ref.workout.exercises.length} упр., ≈${ref.workout.kcal} ккал`}
          onClick={() => vm.go({ name: "detail", pi: ref.phaseIndex, wi: ref.workoutIndex, day: today })} />
      ))}

      {!finished && (
        <>
          <h2 class="section-title">{shift === 0 ? "Эта неделя" : "Неделя плана"}</h2>
          <WeekHeader monday={mondayOf(shown)} onPrev={() => setShift(shift - 1)} onNext={() => setShift(shift + 1)} />
          <section class="card day-dots">
            {days.map((d) => <DayDot d={d} today={today} done={doneDays.has(d.day)} />)}
          </section>
          <WeekPlanCard plan={plan} days={days} today={today} doneDays={doneDays} cat={cat} onOpen={openDay} />
        </>
      )}

      <RecoveryRow />
      {!finished && <WeeklyCard />}

      <div class={`tiles3${p?.sex === "FEMALE" ? " four" : ""}`}>
        <button class="atile" onClick={() => vm.go({ name: "full" })}><Icons.List style={{ color: "var(--water)" }} /><span>Весь план</span></button>
        <button class="atile" onClick={() => vm.go({ name: "history" })}><Icons.History style={{ color: "var(--fat)" }} /><span>История</span></button>
        {p?.sex === "FEMALE" && <button class="atile" onClick={() => vm.go({ name: "library" })}><Icons.Workouts style={{ color: "var(--accent)" }} /><span>Упражнения</span></button>}
        <button class="atile" onClick={() => vm.go({ name: "setup" })}><Icons.Refresh style={{ color: "var(--text2)" }} /><span>Новый план</span></button>
      </div>
      <AskAiChips quicks={AI_QUICKS.WORKOUTS} />

      {streakOpen && <WorkoutStreakWindow s={streak} onClose={() => setStreakOpen(false)} />}
    </div>
  );
}

/** «Итоги недели»: what the weekly review is doing, or when it was last done. */
function WeeklyCard() {
  const s = useAppState();
  const vm = useWvm();
  const last = s.data.reviews.reduce<number | null>((m, r) => (m == null || r.createdAt > m ? r.createdAt : m), null);
  const status = vm.corr.kind === "running" ? "ИИ разбирает вашу неделю…"
    : vm.corr.kind === "review" ? "Корректировка готова — посмотрите и примените."
    : last != null ? `Последняя корректировка: ${new Date(last).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}`
    : "Раз в неделю взвесьтесь, и ИИ подстроит план под ваши результаты.";
  return (
    <button class="card row-card" onClick={() => vm.go({ name: "weekly" })}>
      <span class="badge-ico weekly-ico"><Icons.Sparkle /></span>
      <span class="grow"><b>Итоги недели</b><small>{status}</small></span>
      <Icons.ChevronRight class="chev" />
    </button>
  );
}

/** Today's planned workout; also used on «Главная». */
export function TodayWorkoutCard({ title, details, done, onClick }: { title: string; details: string; done: boolean; onClick: () => void }) {
  return (
    <section class="card today-card" onClick={onClick}>
      <div class="label"><Icons.Workouts /> Тренировка</div>
      <h2>{title}</h2>
      <p>{done ? "Выполнено сегодня" : details}</p>
      <div class="actions">
        <button class={`btn${done ? " secondary" : ""}`} onClick={(e) => { e.stopPropagation(); onClick(); }}>
          {!done && <Icons.Play />} {done ? "Посмотреть" : "Начать"}
        </button>
      </div>
    </section>
  );
}

function RestCard({ plan, today, doneDays }: { plan: WorkoutPlan; today: number; doneDays: Set<number> }) {
  const next = nextWorkoutDay(plan, today + 1, doneDays);
  return (
    <section class="card">
      <div class="label" style={{ color: "var(--sleep)" }}><Icons.Moon /> <span class="muted">Сегодня отдых</span></div>
      {next && (
        <>
          <h2 style={{ marginTop: 8 }}>{next.workouts[0].workout.title}</h2>
          <p>{DAY_FULL[weekday(next.day) - 1]}, {shortDate(dateOf(next.day))}</p>
        </>
      )}
    </section>
  );
}

const MONTHS_SHORT = ["янв", "февр", "мар", "апр", "мая", "июн", "июл", "авг", "сент", "окт", "нояб", "дек"];

function WeekHeader({ monday, onPrev, onNext }: { monday: number; onPrev: () => void; onNext: () => void }) {
  const a = dateOf(monday), b = dateOf(monday + 6);
  const text = a.getMonth() === b.getMonth() ? `${a.getDate()} – ${shortDate(b)}` : `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]}`;
  return (
    <div class="week-head">
      <button class="round small" aria-label="Прошлая неделя" onClick={onPrev}><Icons.ChevronLeft /></button>
      <div class="grow center">{text}</div>
      <button class="round small" aria-label="Следующая неделя" onClick={onNext}><Icons.ChevronRight /></button>
    </div>
  );
}

function DayDot({ d, today, done }: { d: ScheduledDay; today: number; done: boolean }) {
  const isToday = d.day === today;
  const planned = d.workouts.length > 0;
  const cls = ["ddot", done ? "done" : "", isToday ? "today" : "", planned && !done ? (d.day < today ? "missed" : "planned") : ""].join(" ");
  return (
    <div class={cls}>
      <span class="w">{DAY_SHORT[weekday(d.day) - 1]}</span>
      <i>{done ? <Icons.Check /> : dateOf(d.day).getDate()}</i>
    </div>
  );
}

/**
 * «Неделя 3: Нагрузка» — bars for the week's workouts (filled = done), «Выполнено 1 из 3», then a card per
 * workout with the muscle figure, length, number of exercises and muscle tags.
 */
function WeekPlanCard({ plan, days, today, doneDays, cat, onOpen }: {
  plan: WorkoutPlan; days: ScheduledDay[]; today: number; doneDays: Set<number>; cat: Catalog; onOpen: (d: ScheduledDay) => void;
}) {
  const withWorkouts = days.filter((d) => d.workouts.length);
  const week = days[0]?.week ?? 0;
  const pi = phaseIndexForWeek(plan, week);
  const phase = pi != null ? plan.phases[pi] : null;
  const done = withWorkouts.filter((d) => doneDays.has(d.day)).length;
  return (
    <>
      <section class="card">
        <h2>{phase ? `Неделя ${week}: ${phase.name}` : week < 1 ? "План ещё не начался" : "План завершён"}</h2>
        {withWorkouts.length ? (
          <>
            <div class="week-bars">{withWorkouts.map((d) => <i class={doneDays.has(d.day) ? "on" : ""} />)}</div>
            <p class="small">Выполнено {done} из {withWorkouts.length}{phase?.effort ? ` · усилие ${phase.effort} из 10` : ""}</p>
          </>
        ) : <p class="small">На этой неделе тренировок по плану нет.</p>}
      </section>
      {withWorkouts.map((d) => <PlanWorkoutCard d={d} today={today} done={doneDays.has(d.day)} cat={cat} onClick={() => onOpen(d)} />)}
    </>
  );
}

function PlanWorkoutCard({ d, today, done, cat, onClick }: { d: ScheduledDay; today: number; done: boolean; cat: Catalog; onClick: () => void }) {
  const w = d.workouts[0].workout;
  const isToday = d.day === today;
  const missed = !done && d.day < today;
  const woman = isWoman();
  const muscles: string[] = woman ? workoutZones(w.exercises, cat) : workoutMuscles(w.exercises, cat);
  const status = done ? " · выполнено" : missed ? " · пропущено" : isToday ? " · сегодня" : "";
  const color = done ? "var(--success)" : missed ? "var(--danger)" : isToday ? "var(--accent)" : "var(--text2)";
  return (
    <button class={`card pw-card${isToday && !done ? " today" : ""}`} onClick={onClick}>
      <BodyFigure muscles={muscles} class="pw-fig" />
      <span class="grow">
        <span class="pw-date" style={{ color }}>{DAY_SHORT[weekday(d.day) - 1]}, {shortDate(dateOf(d.day))}{status}</span>
        <b>{w.title}</b>
        <small>{w.durationMin} мин · {w.exercises.length} {plural(w.exercises.length, "упражнение", "упражнения", "упражнений")}</small>
        {muscles.length > 0 && <span class="tags">{muscles.slice(0, 4).map((m) => <span>{woman ? zoneName(m) : muscleShort(m as Muscle)}</span>)}</span>}
      </span>
      {done ? <span class="done-mark"><Icons.Check /></span> : <Icons.ChevronRight class="chev" />}
    </button>
  );
}

function WorkoutStreakWindow({ s, onClose }: { s: WorkoutStreak; onClose: () => void }) {
  const weeks = plural(s.weeks, "неделя", "недели", "недель");
  const left = Math.max(0, s.plannedThisWeek - s.doneThisWeek);
  const hint = s.plannedThisWeek === 0
    ? "На этой неделе тренировок по плану нет — серия сохранится."
    : left === 0
      ? `Эта неделя уже выполнена: ${s.doneThisWeek} из ${s.plannedThisWeek}. Серия станет больше в понедельник.`
      : `На этой неделе сделано ${s.doneThisWeek} из ${s.plannedThisWeek}. Осталось ${left} — и серия продолжится.`;
  return (
    <Window title="Серия тренировок" onClose={onClose}>
      <div class="streak-big water"><Icons.Flame /> {s.weeks}</div>
      <p class="center">{weeks} подряд без пропусков плана</p>
      <div class="streak-week w8">
        {s.lastWeeks.map((m, i) => (
          <div class={`sw ${m.toLowerCase()}`}><span>−{s.lastWeeks.length - i}</span><i>{m === "DONE" ? <Icons.Check /> : m === "MISSED" ? <Icons.Close /> : "—"}</i></div>
        ))}
      </div>
      <p>{hint}</p>
      <p class="muted small">Кружки — последние 8 недель: ✓ всё по плану, ✕ был пропуск, — тренировок не было в плане.</p>
    </Window>
  );
}

/** For «Главная»: today's workout of the plan, if there is one. */
export function todayWorkout(): { title: string; details: string; done: boolean } | null {
  const s = getState();
  const plan = planOf(s);
  if (!plan || planUnsafe(profileOf(s), plan)) return null;
  const today = epochDay();
  const ref = dayOf(plan, today).workouts[0];
  if (!ref) return null;
  const w = ref.workout;
  return {
    title: w.title, done: s.data.workoutLogs.some((l) => l.epochDay === today),
    details: `Сегодня, ${w.durationMin} мин, ${w.exercises.length} упр., ≈${w.kcal} ккал`,
  };
}
