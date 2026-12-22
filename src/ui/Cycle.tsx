// «Календарь цикла»: marking the days, what is expected next, and the lighter workout for a hard day.
import { useState } from "preact/hooks";
import { PHASE_NAME, PHASE_TIP, cycleNow, lighter, parseCycle, predicted, stats, type CycleData } from "../calc/cycle";
import { womanState } from "../calc/women";
import { dateOf, epochDay, shortDate } from "../dates";
import { plural } from "../format";
import { getState, planOf, profileOf, setPref, useAppState } from "../store";
import { DAY_SHORT, dayOf, weekday } from "../workouts/schedule";
import { Toggle } from "./food/parts";
import { Icons } from "./icons";
import { Sheet, toast } from "./kit";
import { wvm } from "./workouts/vm";
import "./cycle.css";

const KEY = "web_cycle";
const read = () => parseCycle(getState().prefs[KEY]);
const save = (c: CycleData) => setPref(KEY, JSON.stringify(c));
const toggleDay = (d: number) => {
  const c = read();
  return save({ ...c, days: c.days.includes(d) ? c.days.filter((x) => x !== d) : [...c.days, d].sort((a, b) => a - b) });
};
const days = (n: number) => `${n} ${plural(n, "день", "дня", "дней")}`;
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

function when(inDays: number, nextStart: number): string {
  return inDays > 1 ? `Следующие примерно ${shortDate(dateOf(nextStart))}, через ${days(inDays)}` : inDays === 1 ? "Следующие ожидаются завтра" : inDays === 0 ? "Ожидаются сегодня" : `Ожидались ${shortDate(dateOf(nextStart))}`;
}

export function cycleRow(prefs: Record<string, string>): string {
  const n = cycleNow(parseCycle(prefs[KEY]).days);
  return n ? `День ${n.day} · ${PHASE_NAME[n.phase].toLowerCase()}` : "Отметьте первый день месячных";
}

export function CycleSheet({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const c = parseCycle(s.prefs[KEY]);
  const today = epochDay();
  const now = cycleNow(c.days, today);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const first = epochDay(month);
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const next = predicted(c.days, today);
  const st = stats(c.days, today);
  const shift = (k: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + k, 1));
  return (
    <Sheet title="Календарь цикла" sub="Нажмите на дни, когда были месячные" onClose={onClose}>
      <section class="card">
        <div class="week-head">
          <button class="round small" aria-label="Прошлый месяц" onClick={() => shift(-1)}><Icons.ChevronLeft /></button>
          <div class="grow center"><b>{MONTHS[month.getMonth()]} {month.getFullYear()}</b></div>
          <button class="round small" aria-label="Следующий месяц" onClick={() => shift(1)}><Icons.ChevronRight /></button>
        </div>
        <div class="cyc-grid">
          {DAY_SHORT.map((d) => <span class="w">{d}</span>)}
          {Array.from({ length: weekday(first) - 1 }, () => <span />)}
          {Array.from({ length: count }, (_, i) => {
            const d = first + i, on = c.days.includes(d), soon = !on && next.has(d);
            return (
              <button class={`cyc-day${on ? " on" : ""}${soon ? " soon" : ""}${d === today ? " today" : ""}`} aria-pressed={on} disabled={d > today}
                aria-label={`${shortDate(dateOf(d))}${on ? ", месячные" : soon ? ", ожидаются месячные" : ""}`} onClick={() => void toggleDay(d)}>{i + 1}</button>
            );
          })}
        </div>
        <p class="note cyc-legend"><i class="on" /> отмечено <i class="soon" /> ожидается</p>
      </section>
      {now ? (
        <section class="card">
          <h2>День {now.day}: {PHASE_NAME[now.phase].toLowerCase()}</h2>
          <p>{when(now.inDays, now.nextStart)}.</p>
          <p>{PHASE_TIP[now.phase]}</p>
          <p class="note">{st.own ? `Ваш цикл в среднем ${days(st.cycle)}, месячные ${days(st.period)}.` : "Пока расчёт по обычным 28 дням. Когда отметите два начала подряд, он станет вашим."}</p>
        </section>
      ) : <div class="panel"><p class="note">Отметьте первый день последних месячных — появятся день цикла и примерная дата следующих.</p></div>}
      <section class="card">
        <Toggle label="Показывать на главной" on={!c.hidden} onChange={(v) => void save({ ...read(), hidden: !v })} />
        <Toggle label="Учитывать в советах ИИ" on={!!c.share} onChange={(v) => void save({ ...read(), share: v })} />
        <p class="note">Если включить, вместе с вопросом к ИИ уйдёт день цикла. Без этого данные остаются только на телефоне и в вашей резервной копии.</p>
      </section>
      <p class="note">Даты примерные. Для защиты от беременности или её планирования календарь не подходит.</p>
    </Sheet>
  );
}

/** The card on «Главная». */
export function CycleCard() {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const p = profileOf(s);
  const c = parseCycle(s.prefs[KEY]);
  const today = epochDay();
  if (p?.sex !== "FEMALE" || c.hidden) return null;
  const st = womanState(p, today);
  if (st === "PREGNANT" || (st !== "NONE" && !c.days.length)) return null; // after birth the cycle comes back later
  const n = cycleNow(c.days, today);
  const marked = c.days.includes(today);
  const askToday = !marked && (!n || n.inDays <= 3 || (n.day > 1 && c.days.includes(today - 1)));
  const plan = planOf(s);
  const ref = plan ? dayOf(plan, today).workouts[0] : null;
  const canLight = ref && n && (n.phase === "PERIOD" || n.phase === "LATE" || n.inDays <= 3) && !c.light?.includes(today)
    && !s.data.workoutLogs.some((l) => l.epochDay === today) && !wvm.active;
  const makeLight = async () => {
    await wvm.editExercises(ref!.phaseIndex, ref!.workoutIndex, today, false, lighter);
    await save({ ...read(), light: [...(read().light ?? []).filter((d) => d > today - 7), today] });
    toast("Сегодняшняя тренировка стала легче");
  };
  return (
    <>
      <section class="card cycle-card">
        <button class="cyc-main" onClick={() => setOpen(true)}>
          <span class="label" style={{ color: "var(--heart)" }}><Icons.Heart /> <span class="muted">Цикл</span></span>
          <b>{n ? `День ${n.day} · ${PHASE_NAME[n.phase].toLowerCase()}` : "Отметьте первый день месячных"}</b>
          {n && <small>{when(n.inDays, n.nextStart)}</small>}
        </button>
        {(askToday || canLight) && (
          <div class="actions">
            {askToday && <button class="btn secondary" onClick={() => void toggleDay(today)}>{c.days.includes(today - 1) ? "Сегодня ещё идут" : "Начались сегодня"}</button>}
            {canLight && <button class="btn secondary" onClick={makeLight}>Облегчить тренировку</button>}
          </div>
        )}
        {c.light?.includes(today) && ref && <p class="small">Сегодня лёгкий вариант: меньше подходов и веса.</p>}
      </section>
      {open && <CycleSheet onClose={() => setOpen(false)} />}
    </>
  );
}
