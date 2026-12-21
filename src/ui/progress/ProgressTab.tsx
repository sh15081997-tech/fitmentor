// «Прогресс» (ui/progress/ProgressTab.kt, MuscleCards.kt, WeekBalanceCard.kt): the report for a period, streaks,
// weight, workouts, exercises, muscles, nutrition, steps (and band data from an Android copy), achievements, facts.
import { useMemo, useState } from "preact/hooks";
import {
  ACHIEVEMENTS, AXES, PERIODS, buildProgress, dec1, delta, deltaPct, hm, muscleProgress, plannedInMonth, signedUnit, tonnes, weekAvg,
  weekBalance, weekEaten, weekSpent, weekValues, type Bucket, type Period, type ProgressUi, type WeekBalance,
} from "../../calc/progress";
import { dateOf, epochDay } from "../../dates";
import { int, plural } from "../../format";
import type { PlanExercise } from "../../model";
import { analysisOf, planOf, profileOf, useAppState, type State } from "../../store";
import { guessMuscle, muscleOf, muscleShort, useCatalog, type Catalog } from "../../workouts/catalog";
import { AdvisorCard } from "../advisor/Advisor";
import { avm } from "../advisor/vm";
import { Icons } from "../icons";
import { Window } from "../kit";
import { FactWindow, FactsRow, type FactPage } from "../learn";
import { StepsDialog } from "../steps/Steps";
import { WeightDialog } from "../weight/Weight";
import { MuscleTile, PlanExerciseVisual, ProgressRing } from "../workouts/Visuals";
import { AchievementsGrid, achievementsCount } from "./Achievements";
import { BarChart, LineChart, MonthCalendar, WeekBars } from "./Charts";
import { logsOf, progressInput } from "./input";
import "./progress.css";

const MON_GEN = ["янв", "февр", "мар", "апр", "мая", "июн", "июл", "авг", "сент", "окт", "нояб", "дек"];
const MON_ST = ["янв", "февр", "март", "апр", "май", "июнь", "июль", "авг", "сент", "окт", "нояб", "дек"];
const MON_FULL = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

const dayLabel = (day: number) => { const d = dateOf(day); return `${d.getDate()} ${MON_GEN[d.getMonth()]}`; };
const fullDate = (day: number) => { const d = dateOf(day); return `${d.getDate()} ${MON_FULL[d.getMonth()]} ${d.getFullYear()}`; };
const bucketLabel = (b: Bucket) => (b === "DAY" ? dayLabel
  : b === "WEEK" ? (d: number) => "нед. " + dayLabel(d)
    : (d: number) => { const x = dateOf(d); return `${MON_ST[x.getMonth()]} ${String(x.getFullYear()).slice(2)}`; });
const days = (n: number) => plural(n, "день", "дня", "дней");
const weeks = (n: number) => plural(n, "неделя", "недели", "недель");

export function ProgressTab() {
  const s = useAppState();
  const [period, setPeriodState] = useState<Period>(avm.period);
  const setPeriod = (p: Period) => { avm.period = p; setPeriodState(p); };
  const today = epochDay();
  const inp = useMemo(() => progressInput(s, today), [s.data, today]);
  const u = useMemo(() => buildProgress(inp, period), [inp, period]);
  const [fact, setFact] = useState<FactPage | null>(null);
  const label = bucketLabel(u.bucket);

  return (
    <div class="screen progress">
      <header class="screen-head"><h1>Прогресс</h1></header>
      <AdvisorCard />
      <div class="seg-tabs" role="tablist">
        {PERIODS.map((x) => <button role="tab" aria-selected={period === x.id} class={period === x.id ? "on" : ""} onClick={() => setPeriod(x.id)}>{x.label}</button>)}
      </div>

      <ReportCard u={u} hasSleep={s.data.healthDays.some((h) => h.sleepMinutes != null)} />
      <StreaksRow u={u} />

      <h2 class="section-title">Вес</h2>
      <WeightCard u={u} />

      <h2 class="section-title">Тренировки</h2>
      <WorkoutsCard u={u} s={s} today={today} />

      <h2 class="section-title">Упражнения</h2>
      <ExercisesCard u={u} />

      <MuscleSections s={s} today={today} />

      <h2 class="section-title">Питание</h2>
      <WeekBalanceSection s={s} today={today} />
      <NutritionCard u={u} label={label} />

      <BandSection u={u} label={label} />

      <h2 class="section-title">Достижения · {achievementsCount(s)} из {ACHIEVEMENTS.length}</h2>
      <AchievementsGrid s={s} />

      <h2 class="section-title">Полезно знать</h2>
      <FactsRow onOpen={setFact} />
      {fact && <FactWindow page={fact} onClose={() => setFact(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- report

function ReportCard({ u, hasSleep }: { u: ProgressUi; hasSleep: boolean }) {
  const title = { WEEK: "Эта неделя", MONTH: "Последние 30 дней", YEAR: "Последний год", ALL: "За всё время" }[u.period];
  const s = u.summary, p = u.previous;
  const items: { icon: (x: any) => any; color: string; label: string; value: string; delta: string | null }[] = [
    { icon: Icons.Dumbbell, color: "var(--accent)", label: "Тренировки", value: String(s.workouts), delta: p ? delta(s.workouts, p.workouts, "") : null },
    { icon: Icons.Barbell, color: "var(--accent)", label: "Поднято", value: tonnes(s.tonnage), delta: p ? deltaPct(s.tonnage, p.tonnage) : null },
    { icon: Icons.Flame, color: "var(--kcal)", label: "Сожжено", value: `${int(s.workoutKcal)} ккал`, delta: p ? deltaPct(s.workoutKcal, p.workoutKcal) : null },
    { icon: Icons.Food, color: "var(--kcal)", label: "Ккал в день", value: s.avgKcal != null ? int(s.avgKcal) : "—", delta: p ? delta(s.avgKcal, p.avgKcal, "") : null },
    { icon: Icons.Drop, color: "var(--water)", label: "Вода в день", value: s.avgWaterMl != null ? dec1(s.avgWaterMl / 1000) + " л" : "—", delta: p && s.avgWaterMl != null && p.avgWaterMl != null ? signedUnit((s.avgWaterMl - p.avgWaterMl) / 1000, "л") : null },
    { icon: Icons.Steps, color: "var(--steps)", label: "Шагов в день", value: s.avgSteps != null ? int(s.avgSteps) : "—", delta: p ? deltaPct(s.avgSteps, p.avgSteps) : null },
    ...(hasSleep ? [{ icon: Icons.Moon, color: "var(--sleep)", label: "Сон", value: s.avgSleepMin != null ? hm(s.avgSleepMin) : "—", delta: null }] : []),
    { icon: Icons.Scale, color: "var(--accent)", label: "Вес", value: s.weightChange != null ? signedUnit(s.weightChange, "кг") : "—", delta: null },
  ];
  return (
    <section class="card">
      <h3 class="card-title">{title}</h3>
      <div class="muted small">{dayLabel(u.range.from)} — {dayLabel(u.range.to)}{p ? " · в сравнении с предыдущим периодом" : ""}</div>
      <div class="metric-grid">
        {items.map((m) => (
          <div class="metric">
            <span class="pbadge soft" style={{ color: m.color }}><m.icon /></span>
            <div>
              <div class="muted small">{m.label}</div>
              <div class="v">{m.value}</div>
              {m.delta && <div class="d">{m.delta}</div>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function StreaksRow({ u }: { u: ProgressUi }) {
  const t = u.streaks;
  const tile = (title: string, value: number, unit: string, sub: string, Icon: (x: any) => any, color: string) => (
    <section class="card streak-tile">
      <span class={`pbadge${value > 0 ? "" : " soft"}`} style={{ color }}>{value > 0 ? <Icons.Flame /> : <Icon />}</span>
      <div class="n">{value}</div>
      <div class="muted small">{unit}</div>
      <div class="t">{title}</div>
      <div class="muted tiny">{sub}</div>
    </section>
  );
  return (
    <div class="streaks">
      {tile("Учёт еды", t.food, days(t.food), `рекорд ${t.bestFood}`, Icons.Food, "var(--kcal)")}
      {tile("Норма воды", t.water, days(t.water), `рекорд ${t.bestWater}`, Icons.Drop, "var(--water)")}
      {tile("Тренировки", t.perfectWeeks, weeks(t.perfectWeeks), "все по плану", Icons.Calendar, "var(--accent)")}
    </div>
  );
}

// ---------------------------------------------------------------- weight

function WeightCard({ u }: { u: ProgressUi }) {
  const [open, setOpen] = useState(false);
  const f = u.forecast;
  return (
    <>
      <section class="card tappable" onClick={() => setOpen(true)}>
        <div class="row-between">
          <div>
            <div class="muted small">Сейчас</div>
            <div class="big">{u.currentKg != null ? dec1(u.currentKg) : "—"} <span class="of">кг</span></div>
          </div>
          {u.startKg != null && u.currentKg != null && (
            <div class="right">
              <div class="muted small">С начала</div>
              <b>{signedUnit(u.currentKg - u.startKg, "кг")}</b>
            </div>
          )}
        </div>
        <div onClick={(e) => e.stopPropagation()}>
          <LineChart points={u.weightPoints} fromDay={u.chart.from} toDay={u.range.to} color="var(--accent)" format={(v) => dec1(v) + " кг"}
            labelOf={dayLabel} refValue={u.targetKg} refLabel="цель" description="График веса за период" />
        </div>
        {u.weightPoints.length < 2 && <p class="muted small">Взвешивайтесь хотя бы раз в неделю — тогда появится тренд и прогноз.</p>}
        <div class="two-cols">
          <div>
            <div class="muted small">Темп (4 недели)</div>
            <b>{u.trendKgWeek != null ? signedUnit(u.trendKgWeek, "кг/нед") : "мало данных"}</b>
          </div>
          {u.targetKg != null && (
            <div>
              <div class="muted small">Цель {dec1(u.targetKg)} кг</div>
              <b>{u.currentKg != null && Math.abs(u.currentKg - u.targetKg) < 0.3 ? "достигнута" : f != null ? "≈ " + fullDate(f) : "прогноз появится"}</b>
            </div>
          )}
        </div>
        <div class="muted small more">Нажмите, чтобы записать вес или посмотреть все взвешивания <Icons.ChevronRight /></div>
      </section>
      {open && <WeightDialog onClose={() => setOpen(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- workouts

function WorkoutsCard({ u, s, today }: { u: ProgressUi; s: State; today: number }) {
  const t = dateOf(today);
  const [ym, setYm] = useState<[number, number]>([t.getFullYear(), t.getMonth()]);
  const plan = planOf(s);
  const planned = useMemo(() => plannedInMonth(plan, ym[0], ym[1]), [plan, ym[0], ym[1]]);
  const done = useMemo(() => new Set(s.data.workoutLogs.map((l) => l.epochDay)), [s.data.workoutLogs]);
  const pct = u.planned > 0 ? u.done / u.planned : u.done > 0 ? 1 : 0;
  const shift = (d: number) => { const x = new Date(ym[0], ym[1] + d, 1); setYm([x.getFullYear(), x.getMonth()]); };
  const weekly = u.volumeBucket === "WEEK";
  return (
    <section class="card">
      <div class="ring-row">
        <ProgressRing progress={Math.min(1, pct)} size={86} stroke={10}>
          <b class="ring-num">{u.planned > 0 ? `${Math.round(pct * 100)}%` : u.done}</b>
        </ProgressRing>
        <div class="grow">
          <b>{u.planned > 0 ? `Выполнено ${u.done} из ${u.planned}` : `Тренировок: ${u.done}`}</b>
          <div class="muted small">{u.planned > 0 ? "запланированных тренировок за период" : "плана на этот период нет"}</div>
          <div class="muted small">Сожжено на тренировках: {int(u.summary.workoutKcal)} ккал</div>
        </div>
      </div>
      <MonthCalendar year={ym[0]} month={ym[1]} done={done} planned={planned} today={today} onPrev={() => shift(-1)} onNext={() => shift(1)} />
      <h3 class="card-title spaced">Объём: поднятый вес</h3>
      <div class="muted small">{weekly ? "по неделям" : u.volumeBucket === "MONTH" ? "по месяцам" : "по дням"}, вес × повторения</div>
      <BarChart points={u.tonnage} color="var(--accent)" format={tonnes} labelOf={bucketLabel(u.volumeBucket)} description="Тоннаж тренировок" />
    </section>
  );
}

// ---------------------------------------------------------------- exercises

function ExercisesCard({ u }: { u: ProgressUi }) {
  const names = [...u.exercises.entries()].sort((a, b) => b[1].length - a[1].length).map(([n]) => n);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked && names.includes(picked) ? picked : names[0];
  const sessions = selected ? u.exercises.get(selected) ?? [] : [];
  const weighted = sessions.some((x) => x.bestKg > 0);
  const best = weighted && sessions.length ? sessions.reduce((a, b) => (b.e1rm > a.e1rm ? b : a)) : null;
  return (
    <>
      <section class="card">
        {!names.length ? (
          <p class="muted small">Завершите тренировку с указанием веса и повторений — здесь появится рост силы по каждому упражнению.</p>
        ) : (
          <>
            <div class="chips-row scroll">
              {names.slice(0, 12).map((n) => <button class={`chip${n === selected ? " on" : ""}`} onClick={() => setPicked(n)}>{n}</button>)}
            </div>
            <h3 class="card-title">{selected}</h3>
            <div class="muted small">{weighted ? "Лучший подход в каждой тренировке, кг" : "Лучший подход в каждой тренировке, повторений"}</div>
            <LineChart points={sessions.map((x) => [x.epochDay, weighted ? x.bestKg : x.bestReps])} fromDay={u.chart.from} toDay={u.range.to}
              color="var(--accent)" format={(v) => (weighted ? dec1(v) + " кг" : `${Math.round(v)} повт.`)} labelOf={dayLabel}
              description={`Прогресс в упражнении ${selected}`} height={150} />
            {best && <p class="muted small">Расчётный максимум на 1 повтор: ≈ {dec1(best.e1rm)} кг</p>}
          </>
        )}
      </section>
      {u.records.length > 0 && (
        <section class="card">
          <div class="label"><span class="pbadge" style={{ color: "var(--warning)" }}><Icons.Trophy /></span> <b>Личные рекорды</b></div>
          <div class="w-list">
            {u.records.slice(0, 8).map((r) => (
              <div class="w-row">
                <div class="grow">
                  <div class="ellipsis">{r.name}</div>
                  <div class="muted small">{dayLabel(r.epochDay)}{r.kg > r.firstKg ? ` · было ${dec1(r.firstKg)} кг` : ""}</div>
                </div>
                <b>{dec1(r.kg)} кг × {r.reps}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- muscles, last 30 days

function MuscleSections({ s, today }: { s: State; today: number }) {
  const cat = useCatalog();
  const plan = planOf(s);
  const planEx = useMemo(() => {
    const m = new Map<string, PlanExercise>();
    for (const ph of plan?.phases ?? []) for (const w of ph.workouts) for (const e of w.exercises) if (!m.has(e.name)) m.set(e.name, e);
    return m;
  }, [plan]);
  const mp = useMemo(() => muscleProgress(logsOf(s), today, (name) => {
    const e = planEx.get(name);
    return e ? muscleOf(e, cat) : guessMuscle(name);
  }), [s.data.workoutLogs, planEx, cat, today]);
  const [web, setWeb] = useState(false);
  const rows = AXES.map((g) => [g, mp.setsByMuscle.get(g) ?? 0] as const).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <>
      <h2 class="section-title">По упражнениям · 30 дней</h2>
      <section class="card">
        {!mp.bestByExercise.length ? <p class="muted small">За последние 30 дней завершённых подходов нет.</p> : (
          <div class="best-list">
            {mp.bestByExercise.slice(0, 8).map((b) => {
              const e = planEx.get(b.name);
              return (
                <div class="best-row">
                  {e ? <ExerciseThumb e={e} cat={cat} /> : <MuscleTile group={b.muscle} size={52} />}
                  <span class="grow ellipsis">{b.name}</span>
                  <b class="muted">{b.bestKg > 0 ? `${dec1(b.bestKg)} кг` : `${b.bestReps} повт.`}</b>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <h2 class="section-title">По группам мышц · 30 дней</h2>
      <section class="card">
        {rows.map(([g, n]) => (
          <div class="muscle-row">
            <MuscleTile group={g} size={44} />
            <div class="grow">
              <div class="row-between"><span>{muscleShort(g)}</span><b class={n > 0 ? "" : "muted"}>{n}</b></div>
              <div class="bar"><i style={{ width: `${(n / max) * 100}%`, background: "var(--accent)" }} /></div>
            </div>
          </div>
        ))}
        <p class="muted small">Подходы на каждую группу за 30 дней.</p>
        <button class="btn secondary wide" onClick={() => setWeb(true)}>Показать паутинкой</button>
      </section>
      {web && (
        <Window title="Баланс мышц" onClose={() => setWeb(false)}>
          <MuscleRadar sets={mp.setsByMuscle} />
          <p class="muted small">Сколько подходов сделано на каждую группу мышц за 30 дней. Ровная фигура — нагрузка сбалансирована.</p>
        </Window>
      )}
    </>
  );
}

function ExerciseThumb({ e, cat }: { e: PlanExercise; cat: Catalog }) {
  return <div class="thumb52"><PlanExerciseVisual e={e} cat={cat} size={52} /></div>;
}

function MuscleRadar({ sets }: { sets: Map<string, number> }) {
  const values = AXES.map((g) => sets.get(g) ?? 0);
  const max = Math.max(1, ...values);
  const S = 300, c = S / 2, r = S * 0.3;
  const point = (i: number, k: number) => {
    const ang = -Math.PI / 2 - Math.PI / AXES.length + (2 * Math.PI * i) / AXES.length;
    return [c + r * k * Math.cos(ang), c + r * k * Math.sin(ang)] as const;
  };
  const poly = values.map((v, i) => point(i, v / max).join(",")).join(" ");
  return (
    <svg class="radar" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`Подходы по группам мышц: ${AXES.map((g, i) => `${muscleShort(g)} ${values[i]}`).join(", ")}`}>
      {[1, 2, 3, 4].map((k) => <circle cx={c} cy={c} r={(r * k) / 4} fill="none" stroke="var(--separator)" />)}
      {AXES.map((_, i) => { const [x, y] = point(i, 1); return <line x1={c} y1={c} x2={x} y2={y} stroke="var(--separator)" />; })}
      {values.some((v) => v > 0) && (
        <>
          <polygon points={poly} fill="var(--accent)" fill-opacity="0.28" stroke="var(--accent)" stroke-width="2" />
          {values.map((v, i) => { const [x, y] = point(i, v / max); return <circle cx={x} cy={y} r="4" fill="var(--accent)" />; })}
        </>
      )}
      {AXES.map((g, i) => {
        const [x, y] = point(i, 1.42);
        return (
          <g>
            <text x={x} y={y - 4} text-anchor="middle" class="ax">{muscleShort(g)}</text>
            <text x={x} y={y + 15} text-anchor="middle" class="radar-num">{values[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- nutrition

function WeekBalanceSection({ s, today }: { s: State; today: number }) {
  const [offset, setOffset] = useState(0);
  const p = profileOf(s);
  const a = analysisOf(s);
  const w = useMemo(() => (p ? weekBalance(progressInput(s, today), p, a, offset, new Date()) : null), [s.data, offset, today]);
  if (!w) return null;
  return <WeekBalanceCard w={w} onPrev={() => setOffset(offset - 1)} onNext={() => setOffset(Math.min(0, offset + 1))} />;
}

function WeekBalanceCard({ w, onPrev, onNext }: { w: WeekBalance; onPrev: () => void; onNext: () => void }) {
  const sun = dateOf(w.monday + 6);
  const values = weekValues(w), eaten = weekEaten(w), spentV = weekSpent(w);
  const section = (title: string, v: (number | null)[], color: string, ref: number, refLabel: string) => {
    const avg = weekAvg(v);
    return (
      <div class="wb-section">
        <div class="row-between baseline">
          <b>{title}</b>
          <span><b class="wb-avg">{avg != null ? (avg < 0 ? "−" : "") + int(Math.abs(avg)) : "—"}</b> <span class="muted small">ккал</span></span>
        </div>
        <WeekBars values={v} color={color} refValue={ref} refLabel={refLabel} description={`${title} по дням недели`} />
      </div>
    );
  };
  return (
    <section class="card">
      <div class="week-head">
        <button class="round small" aria-label="Предыдущая неделя" disabled={!w.canGoBack} onClick={onPrev}><Icons.ChevronLeft /></button>
        <div class="grow center"><b>{dateOf(w.monday).getDate()} — {sun.getDate()} {MON_FULL[sun.getMonth()]}</b></div>
        <button class="round small" aria-label="Следующая неделя" disabled={!w.canGoForward} onClick={onNext}><Icons.ChevronRight /></button>
      </div>
      {section(w.gain ? "Ср. профицит в день" : "Ср. дефицит в день", values, "var(--success)", w.goal, "цель")}
      {section("Ср. потребление в день", eaten, "var(--water)", w.norm, "норма")}
      {section("Ср. сожжено в день", spentV, "var(--kcal)", w.expected, "обычно")}
      <p class="muted small">Дефицит и потребление — по дням, когда вы записывали еду. Сегодня считается на текущий момент.</p>
    </section>
  );
}

function NutritionCard({ u, label }: { u: ProgressUi; label: (d: number) => string }) {
  const m = u.macros, n = u.macroNorm;
  const macro = (name: string, v: number, norm: number | undefined, color: string) => (
    <div class="macro-row">
      <div class="row-between"><span>{name}</span><span class="muted">{Math.round(v)} г{norm != null ? ` из ${Math.round(norm)}` : ""}</span></div>
      <div class="bar"><i style={{ width: `${norm ? Math.min(1, v / norm) * 100 : 0}%`, background: color }} /></div>
    </div>
  );
  return (
    <section class="card">
      <h3 class="card-title">Калории</h3>
      <div class="muted small">{u.bucket === "DAY" ? "в среднем за день · дни без записей пропущены" : "в среднем за день"}</div>
      <BarChart points={u.kcal} color="var(--kcal)" format={(v) => int(v) + " ккал"} labelOf={label} refValue={u.kcalNorm} refLabel="норма" description="Калории по дням" />
      <h3 class="card-title spaced">БЖУ в среднем за день</h3>
      <div class="muted small">Дней с записями: {u.foodDays}</div>
      {!m ? <p class="muted small">Нет записей о еде за этот период</p> : (
        <>
          {macro("Белки", m.protein, n?.protein, "var(--protein)")}
          {macro("Жиры", m.fat, n?.fat, "var(--fat)")}
          {macro("Углеводы", m.carbs, n?.carbs, "var(--carbs)")}
        </>
      )}
      <h3 class="card-title spaced">Вода</h3>
      <BarChart points={u.water.map((p) => ({ ...p, value: p.value != null ? p.value / 1000 : null }))} color="var(--water)" format={(v) => dec1(v) + " л"}
        labelOf={label} refValue={u.waterNormMl != null ? u.waterNormMl / 1000 : null} refLabel="норма" description="Вода по дням" height={130} />
    </section>
  );
}

// ---------------------------------------------------------------- steps (and band data from an Android copy)

function BandSection({ u, label }: { u: ProgressUi; label: (d: number) => string }) {
  const [open, setOpen] = useState(false);
  const hasSteps = u.steps.some((p) => p.value != null);
  const hasSleep = u.sleepHours.some((p) => p.value != null);
  const hr = u.restingHr.filter((p) => p.value != null).map((p) => [p.startDay, p.value!] as [number, number]);
  return (
    <>
      <h2 class="section-title">{hasSleep || hr.length ? "Шаги и браслет" : "Шаги"}</h2>
      <section class="card">
        {hasSteps ? (
          <BarChart points={u.steps} color="var(--steps)" format={(v) => int(v)} labelOf={label} refValue={10_000} refLabel="цель" description="Шаги по дням" />
        ) : (
          <p class="muted small">Шагов за этот период нет. На iPhone их можно перенести из «Здоровья» «Командой» или вписать вручную.</p>
        )}
        <button class="btn secondary wide" onClick={() => setOpen(true)}><Icons.Steps /> Добавить шаги</button>
        {hasSleep && (
          <>
            <h3 class="card-title spaced">Сон</h3>
            <BarChart points={u.sleepHours} color="var(--sleep)" format={(v) => hm(v * 60)} labelOf={label} refValue={8} refLabel="рекомендуется" description="Сон по дням" height={130} />
          </>
        )}
        {hr.length > 0 && (
          <>
            <h3 class="card-title spaced">Пульс в покое</h3>
            <div class="muted small">Снижение пульса в покое — признак растущей выносливости</div>
            <LineChart points={hr} fromDay={u.chart.from} toDay={u.range.to} color="var(--heart)" format={(v) => `${Math.round(v)} уд/мин`} labelOf={label} description="Пульс в покое" height={130} />
          </>
        )}
        {(hasSleep || hr.length > 0) && <p class="muted small">Сон и пульс — из резервной копии Android, где подключён браслет.</p>}
      </section>
      {open && <StepsDialog onClose={() => setOpen(false)} />}
    </>
  );
}
