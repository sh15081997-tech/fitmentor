// Pace slider, workout-calories choice, calculation ring, weight forecast and the norms (PaceViews.kt, Wizard.kt, AnalysisContent.kt).
import { useEffect, useState } from "preact/hooks";
import { longRuDate } from "../ai/analysis";
import { baseWithoutWorkouts, restDayKcal, sessionKcal, trainingDayKcal } from "../calc/energy";
import { plusWeeks, type WeightForecast } from "../calc/forecast";
import { bmiCategory, glasses } from "../calc/nutrition";
import * as Paces from "../calc/paces";
import { isPregnant } from "../calc/women";
import type { Goal, Profile, ProfileAnalysis } from "../model";
import { kg2, Opt, ru1 } from "./controls";
import { Icons } from "./icons";
import { WomanNorms } from "./WomanForm";

const th = (n: number) => Math.round(n).toLocaleString("ru-RU");

export function weeksText(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  const w = m10 === 1 && m100 !== 11 ? "неделя" : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? "недели" : "недель";
  return `${n} ${w}`;
}

function paceLook(p: Profile, rate: number, max: number): [string, string] {
  if (Paces.tooSlow(p, rate)) return ["Слишком медленно", "var(--warning)"];
  if (rate >= max - 1e-9 && p.goal !== "GAIN_MUSCLE") return ["Максимум безопасного", "var(--kcal)"];
  const pace = Paces.paceOf(p, rate);
  return pace === "COMFORT" ? ["Комфортный темп", "var(--success)"] : pace === "MEDIUM" ? ["Оптимальный темп", "var(--accent)"] : ["Быстрый темп", "var(--kcal)"];
}

/** «Темп»: counts by the formula at once. [onDone] when the finger is lifted. */
export function PaceSlider({ p, rate, onChange, onDone }: { p: Profile; rate: number; onChange: (r: number) => void; onDone?: (r: number) => void }) {
  if (!Paces.hasPaces(p)) return null;
  const min = Paces.MIN_RATE;
  const max = Paces.maxRate(p);
  const r = Math.min(max, Math.max(min, rate));
  const o = Paces.custom(p, r);
  const [label, color] = paceLook(p, r, max);
  const gain = o.kgPerWeek > 0;
  const snap = (v: number) => Math.round(Math.min(max, Math.max(min, Math.round(v / Paces.RATE_STEP) * Paces.RATE_STEP)) * 100) / 100;
  const pct = ((r - min) / Math.max(0.0001, max - min)) * 100;
  return (
    <div class="panel">
      <div class="cap">Темп</div>
      <div><b style={{ fontSize: "2.2rem" }}>{gain ? "+" : "−"}{kg2(Math.abs(o.kgPerWeek))}</b> <span class="muted">кг в неделю</span></div>
      <span class="pace-label" style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}>{label}</span>
      <input type="range" min={min} max={max} step={Paces.RATE_STEP} value={r} aria-label="Темп, кг в неделю"
        style={{ "--pct": `${pct}%`, "--c": color, marginTop: 8 }}
        onInput={(e) => onChange(snap(Number((e.target as HTMLInputElement).value)))}
        onChange={(e) => onDone?.(snap(Number((e.target as HTMLInputElement).value)))} />
      <div class="scale"><span>{kg2(min)}</span>{!gain && <span>медленно &lt; 0,25</span>}<span>{kg2(max)}</span></div>
      <div class="facts2">
        <div><b>{th(o.dailyCalories)} ккал</b><span>в день</span></div>
        <div><b>{weeksText(o.weeks)}</b><span>до цели</span></div>
      </div>
      <p class="note" style={{ marginTop: 8 }}>Цель к {longRuDate(plusWeeks(new Date(), o.weeks))} · Б {o.proteinG} · Ж {o.fatG} · У {o.carbsG}&nbsp;г</p>
      {Paces.tooSlow(p, r)
        ? <p class="note warn" style={{ marginTop: 4 }}>Так вес будет уходить очень долго — легко потерять мотивацию. Обычно лучше 0,25–{kg2(max)} кг в неделю.</p>
        : <p class="note" style={{ marginTop: 4 }}>Считается по формуле сразу. Быстрее {kg2(max)} кг в неделю нельзя — это небезопасно.</p>}
    </div>
  );
}

export function WorkoutKcalChoice({ p, base, onChange }: { p: Profile; base: number; onChange: (p: Profile) => void }) {
  return (
    <div class="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div class="q" style={{ margin: 0 }}>Учитывать калории тренировок в дневной цели?</div>
      <Opt pic="🔥" label="Да, добавлять сожжённое" on={p.addWorkoutKcal} onClick={() => onChange({ ...p, addWorkoutKcal: true, moreOnTrainingDays: false })}
        hint={`Без тренировки ${th(baseWithoutWorkouts(p, base))} ккал, в день тренировки — плюс сожжённое (≈ ${sessionKcal(p)} ккал)`} />
      <Opt pic="⚖️" label="Нет" on={!p.addWorkoutKcal} onClick={() => onChange({ ...p, addWorkoutKcal: false })} hint="Тренировки уже заложены в норму" />
      {!p.addWorkoutKcal && (
        <>
          <div class="q" style={{ margin: "6px 0 0" }}>Как распределить калории по дням?</div>
          <Opt pic="🍽️" label="Поровну каждый день" on={!p.moreOnTrainingDays} onClick={() => onChange({ ...p, moreOnTrainingDays: false })} hint={`Каждый день ${th(base)} ккал`} />
          <Opt pic="🏅" label="Больше в дни тренировок" on={p.moreOnTrainingDays} onClick={() => onChange({ ...p, moreOnTrainingDays: true })}
            hint={p.trainingDaysPerWeek >= 1 && p.trainingDaysPerWeek <= 6
              ? `Тренировка — ${th(trainingDayKcal(p, base))} ккал, отдых — ${th(restDayKcal(p, base))} ккал. За неделю столько же.`
              : "При тренировках каждый день норма одинаковая"} />
        </>
      )}
    </div>
  );
}

const CALC_STAGES = ["Изучаю анкету", "Считаю обмен веществ и расход", "Подбираю безопасный темп", "Составляю нормы калорий и БЖУ"];

/** Ring of dots that light up while the plan is computed. */
export function AnalysisRing({ progress }: { progress: number }) {
  const dots = 44;
  const lit = Math.round(progress * dots);
  return (
    <div class="ring">
      <div class="ring-box">
        <svg viewBox="0 0 250 250" aria-hidden="true">
          <circle cx="125" cy="125" r="87" fill="var(--accent-soft)" />
          {Array.from({ length: dots }, (_, i) => {
            const a = -Math.PI / 2 + (2 * Math.PI * i) / dots;
            const on = i < lit;
            return <circle cx={125 + 113 * Math.cos(a)} cy={125 + 113 * Math.sin(a)} r={i === lit - 1 ? 7.5 : on ? 5.5 : 4.5}
              fill={on ? "var(--accent)" : "var(--fill)"} opacity={on ? 0.55 + (0.45 * i) / dots : 1} />;
          })}
        </svg>
        <div class="pct"><b>{Math.round(progress * 100)}%</b><span>готово</span></div>
      </div>
      <div class="stages">
        {CALC_STAGES.map((s, i) => {
          const done = progress >= (i + 1) / (CALC_STAGES.length + 0.3);
          const active = !done && progress >= i / (CALC_STAGES.length + 0.3);
          return <div class={done ? "on done" : active ? "on active" : ""}><i>{done && <Icons.Check />}</i>{s}</div>;
        })}
      </div>
    </div>
  );
}

/** Creeps to 92 % while waiting, then runs to 100 % when [done]. */
export function useCreep(done: boolean, onFull: () => void) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const from = v;
    const t0 = performance.now();
    const target = done ? 1 : 0.92;
    const dur = done ? 700 : 9000 * (0.92 - from) / 0.92;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / Math.max(1, dur));
      const e = done ? 1 - (1 - k) ** 3 : k;
      setV(from + (target - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else if (done) setTimeout(onFull, 500);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [done]);
  return v;
}

const shortRu = (d: Date) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");

export function ForecastChart({ f }: { f: WeightForecast }) {
  const W = 340, H = 190, top = 30, bottom = H - 28, left = 12, right = W - 12;
  const ws = f.points.map((p) => p.weightKg);
  const wMax = Math.max(...ws), wMin = Math.min(...ws);
  const span = Math.max(0.5, wMax - wMin);
  const x = (w: number) => left + ((right - left) * w) / f.totalWeeks;
  const y = (w: number) => top + (bottom - top) * ((wMax - w) / span);
  const first = f.points[0], last = f.points[f.points.length - 1];
  let lastLabel = -1e9;
  return (
    <div class="panel">
      <svg class="fc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Прогноз веса: с ${ru1(first.weightKg)} до ${ru1(last.weightKg)} кг за ${weeksText(f.totalWeeks)}`}>
        <defs>
          <linearGradient id="fcg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="var(--accent)" stop-opacity="0.28" />
            <stop offset="1" stop-color="var(--accent)" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 1, 2].map((i) => <line x1={left} x2={right} y1={top + ((bottom - top) * i) / 2} y2={top + ((bottom - top) * i) / 2} stroke="var(--separator)" stroke-dasharray="4 6" />)}
        <path d={`M${x(0)},${y(first.weightKg)} L${x(f.totalWeeks)},${y(last.weightKg)} L${x(f.totalWeeks)},${bottom} L${x(0)},${bottom}Z`} fill="url(#fcg)" />
        <line x1={x(0)} y1={y(first.weightKg)} x2={x(f.totalWeeks)} y2={y(last.weightKg)} stroke="var(--accent)" stroke-width="4" stroke-linecap="round" />
        {f.points.map((pt, i) => {
          const goal = i === f.points.length - 1;
          const px = x(pt.weeks), py = y(pt.weightKg);
          const nextX = f.points[i + 1] ? x(f.points[i + 1].weeks) : null;
          const crowded = px - lastLabel < 64 || (nextX != null && i + 1 === f.points.length - 1 && nextX - px < 64);
          const label = !crowded || goal;
          if (label) lastLabel = px;
          const anchor = i === 0 ? "start" : goal ? "end" : "middle";
          const tx = i === 0 ? Math.max(2, px - 8) : goal ? Math.min(W - 2, px + 8) : px;
          return (
            <g>
              <circle cx={px} cy={py} r={goal ? 8 : 6} fill={goal ? "var(--accent)" : "var(--knob)"} stroke="var(--accent)" stroke-width="3" />
              {label && <text x={tx} y={Math.max(12, py - 14)} text-anchor={anchor} font-size="12" font-weight="650" fill="var(--text)">{ru1(pt.weightKg)}</text>}
              {label && <text x={tx} y={H - 4} text-anchor={anchor} font-size="11" fill="var(--text2)">{i === 0 ? "сегодня" : shortRu(pt.date)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ForecastTimeline({ f }: { f: WeightForecast }) {
  return (
    <div class="panel timeline">
      {f.points.map((pt, i) => {
        const lastOne = i === f.points.length - 1;
        return (
          <div class={lastOne ? "last" : ""}>
            <div class="dot"><i />{!lastOne && <s />}</div>
            <div class="l"><b>{pt.label}</b><span>{i === 0 ? "сейчас" : longRuDate(pt.date)}</span></div>
            <div class="w">{ru1(pt.weightKg)} кг</div>
          </div>
        );
      })}
      <p class="note" style={{ marginTop: 10 }}>Темп: {f.rateKgPerWeek > 0 ? "+" : "−"}{ru1(Math.abs(f.rateKgPerWeek))} кг в неделю · {weeksText(f.totalWeeks)}</p>
    </div>
  );
}

export function Milestones({ goal }: { goal: Goal }) {
  const items: [string, string, string][] = goal === "ENDURANCE" ? [
    ["🚩", "Первая неделя", "Втягиваетесь в режим, тело привыкает к нагрузке"],
    ["💓", "Через месяц", "Легче дышится на кардио, пульс успокаивается быстрее"],
    ["🏁", "Через 3 месяца", "Заметно дольше и быстрее — без прежней усталости"],
  ] : goal === "HEALTH" ? [
    ["🚩", "Первая неделя", "Режим, движение и нормальная еда входят в привычку"],
    ["⚡", "Через месяц", "Больше энергии днём, лучше сон"],
    ["❤️", "Через 3 месяца", "Крепче спина и суставы, стабильное самочувствие"],
  ] : [
    ["🚩", "Первая неделя", "Тело привыкает к тренировкам, появляется режим"],
    ["📈", "Через месяц", "Растут рабочие веса и повторения"],
    ["⭐", "Через 3 месяца", "Форма заметна в зеркале, вес под контролем"],
  ];
  return (
    <div class="panel" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {items.map(([e, t, h]) => (
        <div class="feature"><span class="ic" style={{ fontSize: "1.4rem" }} aria-hidden="true">{e}</span><div><b>{t}</b><span>{h}</span></div></div>
      ))}
    </div>
  );
}

/** Old profiles (before the slider): take the pace of the current norms as the slider pace. */
export function withNormsPace(p: Profile, a: ProfileAnalysis | null): Profile {
  if (p.paceKgPerWeek != null || !Paces.hasPaces(p)) return p;
  const w = a ? Math.abs(a.weeklyWeightChangeKg) : 0;
  if (w < Paces.MIN_RATE) return p;
  return { ...p, paceKgPerWeek: Math.round(Math.round(w / Paces.RATE_STEP) * Paces.RATE_STEP * 100) / 100 };
}

/** Norms + summary + advice (AnalysisContent.kt). */
export function NormsView({ a, p, onRate }: { a: ProfileAnalysis; p: Profile; onRate?: (rate: number) => void }) {
  const pp = withNormsPace(p, a);
  const [rate, setRate] = useState(() => Paces.defaultRate(pp));
  useEffect(() => setRate(Paces.defaultRate(pp)), [pp.paceKgPerWeek, a.createdAt]);
  const slider = a.paces.length > 0 && onRate && Paces.hasPaces(p);
  const change = a.weeklyWeightChangeKg;
  return (
    <>
      {a.manual && <p class="note">Свои нормы, введены вручную. Чтобы вернуться к расчёту, сдвиньте темп или пересчитайте.</p>}
      {slider && (
        <>
          <PaceSlider p={pp} rate={rate} onChange={setRate} onDone={(r) => onRate!(r)} />
          <div class="q">Нормы на день</div>
        </>
      )}
      <WomanNorms p={p} />
      <div class="norms">
        <Norm icon={<Icons.Flame />} color="var(--kcal)" title="Калории" value={String(a.dailyCalories)} unit="ккал в день" />
        <Norm icon={<Icons.Drop />} color="var(--water)" title="Вода" value={`${kg2(a.waterMl / 1000)} л`} unit={`${glasses(a.waterMl)} стаканов`} />
        <Norm third color="var(--protein)" title="Белки" value={String(a.proteinG)} unit="г" />
        <Norm third color="var(--fat)" title="Жиры" value={String(a.fatG)} unit="г" />
        <Norm third color="var(--carbs)" title="Углеводы" value={String(a.carbsG)} unit="г" />
        <Norm icon={<Icons.Profile />} color="var(--accent)" title={isPregnant(p) ? "ИМТ до беременности" : "ИМТ"} value={String(a.bmi).replace(".", ",")} unit={bmiCategory(a.bmi)} />
        {!isPregnant(p) && <Norm icon={<Icons.Scale />} color="var(--accent)" title="Темп" value={(change > 0 ? "+" : "") + String(change).replace(".", ",")} unit="кг в неделю" />}
      </div>
      <section class="card">
        <div class="label" style={{ color: "var(--accent)" }}><Icons.Sparkle /> <b style={{ color: "var(--text)" }}>{a.byAi ? "Разбор от ИИ" : "Расчёт по формулам"}</b></div>
        <p style={{ marginTop: 8, color: "var(--text)" }}>{a.summary}</p>
        {a.termComment && <p>{a.termComment}</p>}
      </section>
      {a.recommendations.length > 0 && (
        <section class="card"><h2>Рекомендации</h2><ul class="bullets">{a.recommendations.map((r) => <li>{r}</li>)}</ul></section>
      )}
      {a.warnings.length > 0 && (
        <section class="card" style={{ background: "color-mix(in srgb, var(--warning) 12%, var(--card))" }}>
          <div class="label" style={{ color: "var(--warning)" }}><Icons.Info /> <b style={{ color: "var(--text)" }}>Важно</b></div>
          <ul class="bullets">{a.warnings.map((r) => <li>{r}</li>)}</ul>
        </section>
      )}
    </>
  );
}

function Norm({ icon, color, title, value, unit, third }: { icon?: any; color: string; title: string; value: string; unit: string; third?: boolean }) {
  return (
    <div class={`n${third ? " third" : ""}`}>
      <div class="h" style={{ color }}>{icon}<span class="muted">{title}</span></div>
      <div class="v">{value}</div>
      <div class="u">{unit}</div>
    </div>
  );
}
