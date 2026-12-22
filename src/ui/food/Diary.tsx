// The food diary (DiaryScreen of ui/food/FoodTab.kt): week strip, the day's balance and macros,
// four meals, water and the AI review entry.
import { useState } from "preact/hooks";
import { dateOf, epochDay, isoWeekday, shortDate } from "../../dates";
import { MEALS, MEAL_LABEL, parseMeal, portionLabel, sourceMark, type Meal } from "../../food/library";
import { int, liters, plural } from "../../format";
import type { FoodRow } from "../../model";
import { analysisOf, eatenFor, profileOf, useAppState, waterFor, type State } from "../../store";
import { baseAnalysis, glasses } from "../../calc/nutrition";
import { spent } from "../../calc/balance";
import { balanceOf } from "../dayBalance";
import { isPregnant } from "../../calc/women";
import { DeficitGauge, EnoughGauge } from "../Gauge";
import { AI_QUICKS } from "../../ai/advisor";
import { AskAiChips } from "../advisor/Advisor";
import { Icons } from "../icons";
import { Window } from "../kit";
import { FoodLine, MacroStat } from "./parts";
import type { FoodVm } from "./vm";

const DAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

export const MEAL_COLOR: Record<Meal, string> = { BREAKFAST: "var(--fat)", LUNCH: "var(--kcal)", DINNER: "var(--protein)", SNACK: "var(--carbs)" };
export const MEAL_ICON: Record<Meal, (p: any) => any> = { BREAKFAST: Icons.Sunrise, LUNCH: Icons.Sun, DINNER: Icons.Moon, SNACK: Icons.Apple };

export function Diary({ vm }: { vm: FoodVm }) {
  const s = useAppState();
  const today = epochDay();
  const date = vm.date;
  const p = profileOf(s);
  const a = analysisOf(s) ?? (p ? baseAnalysis(p) : null);
  const entries = s.data.food.filter((f) => f.epochDay === date).sort((x, y) => x.createdAt - y.createdAt || x.id - y.id);
  const t = eatenFor(s, date);
  const b = balanceOf(s, date);
  const [info, setInfo] = useState(false);
  const [streakOpen, setStreakOpen] = useState(false);
  const [open, setOpen] = useState<Partial<Record<Meal, boolean>>>({});
  const streak = foodStreak(s, today);
  const d = dateOf(date);
  const carbsNorm = b?.dayNorm.carbsG ?? a?.carbsG ?? null;

  return (
    <div class="screen food">
      <header class="screen-head head-actions">
        <div class="grow">
          <div class="over">{date === today ? `Сегодня, ${shortDate(d)}` : cap(shortDate(d))}</div>
          <h1>Питание</h1>
        </div>
        <button class={`streak${streak.days > 0 ? " on" : ""}`} onClick={() => setStreakOpen(true)} aria-label={`Серия питания: ${streak.days}`}>
          <Icons.Flame /> {streak.days}
        </button>
        <label class="round small date-pick" aria-label="Выбрать дату">
          <Icons.Calendar />
          <input
            type="date"
            max={iso(today)}
            value={iso(date)}
            onChange={(e) => {
              const v = (e.target as HTMLInputElement).value;
              if (v) vm.setDate(epochDay(new Date(v + "T12:00")));
            }}
          />
        </label>
      </header>

      <WeekStrip vm={vm} s={s} today={today} norm={a?.dailyCalories ?? 0} />

      <section class="card">
        {b && p && isPregnant(p) ? <EnoughGauge b={b} onInfo={() => setInfo(true)} /> : b && <DeficitGauge b={b} onInfo={() => setInfo(true)} />}
        {b && (
          <div class="totals">
            <div><div class="name">Сожжено</div><div class="num">{int(spent(b))} <span class="of">из {int(b.expectedSpend)}</span></div></div>
            <div>
              <div class="name">Съедено</div>
              <div class="num">{int(b.eaten)} <span class="of">из {int(b.norm)}</span></div>
              {b.dayNorm.note && <div class="small muted">{b.dayNorm.note}</div>}
            </div>
          </div>
        )}
        <div class="divider" />
        <div class="macros">
          <MacroStat name="Белки" value={pair(t.protein, a?.proteinG)} ratio={ratio(t.protein, a?.proteinG)} color="var(--protein)" />
          <MacroStat name="Жиры" value={pair(t.fat, a?.fatG)} ratio={ratio(t.fat, a?.fatG)} color="var(--fat)" />
          <MacroStat name="Углеводы" value={pair(t.carbs, carbsNorm)} ratio={ratio(t.carbs, carbsNorm)} color="var(--carbs)" />
        </div>
      </section>

      <div class="meals">
        {MEALS.map((m) => {
          const list = entries.filter((e) => parseMeal(e.meal) === m);
          return (
            <MealCard
              meal={m}
              list={list}
              expanded={!!open[m] && list.length > 0}
              onToggle={() => list.length && setOpen({ ...open, [m]: !open[m] })}
              onAdd={() => vm.openAdd(m)}
              onOpen={(e) => vm.editEntry(e)}
            />
          );
        })}
      </div>

      <div class="pair">
        <WaterPanel ml={waterFor(s, date)} norm={a?.waterMl ?? 2000} onAdd={vm.addGlass} onRemove={vm.removeGlass} />
        <button class="card review-entry" onClick={() => vm.set("reviewOpen", true)}>
          <span class="ico"><Icons.Sparkle /></span>
          <span class="t">Разбор питания<small>ИИ подскажет, чего не хватает и что съесть</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
      </div>
      <AskAiChips quicks={AI_QUICKS.FOOD} />

      {info && b && (
        <Window title={b.gain ? "Профицит" : "Дефицит"} onClose={() => setInfo(false)}>
          <p>
            {b.gain
              ? "Профицит — сколько вы съели сверх того, что потратили. Для набора мышц нужен небольшой профицит каждый день."
              : "Дефицит — сколько калорий вы потратили сверх съеденного. Из него и складывается похудение: примерно 7 700 ккал на килограмм."}
          </p>
          <p>Потрачено считается так: обмен веществ в покое, плюс движение и тренировки. На айфоне браслет не подключается, поэтому движение берётся из анкеты.</p>
        </Window>
      )}
      {streakOpen && <StreakWindow streak={streak} onClose={() => setStreakOpen(false)} />}
    </div>
  );
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const pair = (v: number, norm: number | null | undefined) => `${Math.round(v)}` + (norm != null ? ` / ${norm}` : " г");
const ratio = (v: number, norm: number | null | undefined) => (norm != null && norm > 0 ? v / norm : 0);

function iso(day: number): string {
  const d = dateOf(day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function WeekStrip({ vm, s, today, norm }: { vm: FoodVm; s: State; today: number; norm: number }) {
  const date = vm.date;
  const monday = date - (isoWeekday(dateOf(date)) - 1);
  const sunday = monday + 6;
  const m0 = dateOf(monday), m1 = dateOf(sunday);
  const text = m0.getMonth() === m1.getMonth()
    ? `${m0.getDate()} – ${shortDate(m1)}`
    : `${m0.getDate()} ${MONTHS_SHORT[m0.getMonth()]} – ${m1.getDate()} ${MONTHS_SHORT[m1.getMonth()]}`;
  const kcal = new Map<number, number>();
  for (const f of s.data.food) if (f.epochDay >= monday && f.epochDay <= sunday) kcal.set(f.epochDay, (kcal.get(f.epochDay) ?? 0) + f.kcal);
  const nextOk = monday + 7 <= today;
  return (
    <div class="week">
      <div class="week-head">
        <button class="round small" aria-label="Прошлая неделя" onClick={() => vm.setDate(date - 7)}><Icons.ChevronLeft /></button>
        <div class="grow center">{text}</div>
        <button class="round small" aria-label="Следующая неделя" disabled={!nextOk} onClick={() => vm.setDate(Math.min(today, date + 7))}><Icons.ChevronRight /></button>
      </div>
      <div class="week-days">
        {DAY_SHORT.map((w, i) => {
          const d = monday + i;
          const future = d > today;
          const k = norm > 0 ? (kcal.get(d) ?? 0) / norm : 0;
          return (
            <button class={`dd${d === date ? " on" : ""}`} disabled={future} onClick={() => vm.setDate(d)} aria-label={`${w}, ${shortDate(dateOf(d))}`}>
              <span class="w">{w}</span>
              <Ring progress={future ? 0 : k} day={dateOf(d).getDate()} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Ring({ progress, day }: { progress: number; day: number }) {
  const r = 14, c = 2 * Math.PI * r;
  const k = Math.min(1, progress);
  return (
    <svg viewBox="0 0 34 34" width="34" height="34" class="ring34">
      <circle cx="17" cy="17" r={r} fill="none" stroke="var(--track)" stroke-width="3" />
      {k > 0 && <circle cx="17" cy="17" r={r} fill="none" stroke={progress > 1.1 ? "var(--warning)" : "var(--kcal)"} stroke-width="3" stroke-linecap="round"
        stroke-dasharray={`${c * k} ${c}`} transform="rotate(-90 17 17)" />}
      <text x="17" y="21.5" text-anchor="middle">{day}</text>
    </svg>
  );
}

function MealCard({ meal, list, expanded, onToggle, onAdd, onOpen }: {
  meal: Meal; list: FoodRow[]; expanded: boolean; onToggle: () => void; onAdd: () => void; onOpen: (e: FoodRow) => void;
}) {
  const Icon = MEAL_ICON[meal];
  const k = list.reduce((a, e) => a + e.kcal, 0);
  const r = (f: (e: FoodRow) => number) => Math.round(list.reduce((a, e) => a + f(e), 0));
  return (
    <section class="card meal">
      <div class="meal-row">
        <button class="meal-main" onClick={onToggle} aria-expanded={list.length ? expanded : undefined}>
          <span class="meal-ico" style={{ color: MEAL_COLOR[meal] }}><Icon /></span>
          <span class="meal-name">{MEAL_LABEL[meal]}</span>
          {list.length === 0 ? (
            <span class="muted">пусто</span>
          ) : (
            <>
              <span class="meal-sum"><b>{k} ккал</b><small>Б {r((e) => e.protein)} · Ж {r((e) => e.fat)} · У {r((e) => e.carbs)}</small></span>
              <Icons.ChevronDown class={`chev${expanded ? " up" : ""}`} />
            </>
          )}
        </button>
        <button class="round small accent" aria-label={`Добавить: ${MEAL_LABEL[meal].toLowerCase()}`} onClick={onAdd}><Icons.Plus /></button>
      </div>
      {expanded && (
        <div class="meal-list">
          {list.map((e) => (
            <FoodLine name={e.name} sub={[portionLabel(e.unit, e.amount, e.grams), sourceMark(e.source)].filter(Boolean).join(" · ")} kcal={e.kcal} onClick={() => onOpen(e)} />
          ))}
        </div>
      )}
    </section>
  );
}

export function WaterPanel({ ml, norm, onAdd, onRemove }: { ml: number; norm: number; onAdd: () => void; onRemove: () => void }) {
  const n = Math.floor(ml / 250);
  const total = glasses(norm);
  return (
    <section class="card water-panel">
      <div class="row">
        <div class="grow">
          <div class="label" style={{ color: "var(--water)" }}><Icons.Drop /> <span class="muted">Вода</span></div>
          <div class="big" style={{ marginTop: 8 }}>{liters(ml).replace(" л", "")} <span class="of">из {liters(norm)}</span></div>
        </div>
        <button class="round" aria-label="Убрать стакан" disabled={n === 0} onClick={onRemove}><Icons.Minus /></button>
        <button class="round water" aria-label="Добавить стакан 250 мл" onClick={onAdd}><Icons.Plus /></button>
      </div>
      <div class="glasses">
        {Array.from({ length: Math.max(total, n) }, (_, i) => <i class={i < n ? "on" : ""} />)}
      </div>
      <div class="muted small" style={{ marginTop: 8 }}>{n} из {total} {plural(total, "стакана", "стаканов", "стаканов")} по 250 мл</div>
    </section>
  );
}

// ---------------------------------------------------------------- streak

interface FoodStreak { days: number; best: number; week: ("FUTURE" | "DONE" | "TODAY" | "MISSED")[]; todayDone: boolean }

function foodStreak(s: State, today: number): FoodStreak {
  const days = new Set<number>();
  const kcal = new Map<number, number>();
  for (const f of s.data.food) kcal.set(f.epochDay, (kcal.get(f.epochDay) ?? 0) + f.kcal);
  kcal.forEach((k, d) => k > 0 && days.add(d));
  const monday = today - (isoWeekday(dateOf(today)) - 1);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = monday + i;
    return d > today ? "FUTURE" : days.has(d) ? "DONE" : d === today ? "TODAY" : "MISSED";
  }) as FoodStreak["week"];
  let d = days.has(today) ? today : today - 1;
  let n = 0;
  while (days.has(d)) { n++; d--; }
  const sorted = [...days].sort((a, b) => a - b);
  let best = sorted.length ? 1 : 0, run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { days: n, best, week, todayDone: days.has(today) };
}

function StreakWindow({ streak, onClose }: { streak: FoodStreak; onClose: () => void }) {
  const word = plural(streak.days, "день", "дня", "дней");
  return (
    <Window title="Серия питания" onClose={onClose}>
      <div class="streak-big"><Icons.Flame /> {streak.days}</div>
      <p class="center">{word} подряд с записанной едой</p>
      <div class="streak-week">
        {DAY_SHORT.map((w, i) => <div class={`sw ${streak.week[i].toLowerCase()}`}><span>{w}</span><i>{streak.week[i] === "DONE" ? <Icons.Check /> : null}</i></div>)}
      </div>
      <p>
        {streak.todayDone
          ? "Сегодня еда уже записана — серия продолжается. Завтра запишите хотя бы один приём пищи, чтобы она не оборвалась."
          : streak.days > 0 ? "Запишите сегодня хотя бы один приём пищи — иначе серия оборвётся." : "Запишите сегодня приём пищи — и серия начнётся."}
      </p>
      {streak.best > 0 && <p class="muted">Рекорд: {streak.best} {plural(streak.best, "день", "дня", "дней")} подряд</p>}
    </Window>
  );
}
