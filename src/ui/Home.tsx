// «Главная» (ui/main/HomeTab.kt): today's balance, water, weight and the weekly backup reminder.
import { useState } from "preact/hooks";
import { forDay, spent } from "../calc/balance";
import type { AppWorkout } from "../calc/energy";
import { baseAnalysis } from "../calc/nutrition";
import { dateOf, epochDay, longDate, shortDate } from "../dates";
import { dec, int, liters, plural } from "../format";
import {
  addGlass, analysisOf, backupDue, currentWeight, eatenFor, profileOf, removeLastGlass, useAppState, waterFor, type State,
} from "../store";
import { BackupNudge } from "./Backup";
import { DeficitGauge } from "./Gauge";
import { Icons } from "./icons";
import { Window } from "./kit";

export function Home({ onOpenProfile, onStart }: { onOpenProfile: () => void; onStart: () => void }) {
  const s = useAppState();
  const p = profileOf(s);
  const today = epochDay();
  const now = new Date();

  return (
    <div class="screen">
      <header class="screen-head">
        <div class="over">{longDate(now)}</div>
        <h1>Сегодня</h1>
      </header>
      {p ? <Today s={s} today={today} now={now} /> : <Welcome onOpenProfile={onOpenProfile} onStart={onStart} />}
    </div>
  );
}

function Welcome({ onOpenProfile, onStart }: { onOpenProfile: () => void; onStart: () => void }) {
  return (
    <div class="card">
      <h2>Добро пожаловать в ФитМентор</h2>
      <p>Заполните анкету — ФитМентор рассчитает нормы калорий, БЖУ и воды. Или откройте резервную копию из ФитМентора на другом телефоне.</p>
      <div class="actions">
        <button class="btn" onClick={onStart}><Icons.Edit /> Заполнить анкету</button>
        <button class="btn secondary" onClick={onOpenProfile}><Icons.Open /> Открыть копию</button>
      </div>
    </div>
  );
}

function Today({ s, today, now }: { s: State; today: number; now: Date }) {
  const p = profileOf(s)!;
  const a = analysisOf(s) ?? baseAnalysis(p);
  const weightKg = currentWeight(s, p);
  const eaten = eatenFor(s, today);
  const workoutsByDay = new Map<number, AppWorkout[]>();
  for (const l of s.data.workoutLogs) {
    const list = workoutsByDay.get(l.epochDay) ?? [];
    list.push({ title: l.title, kcal: l.kcal, startedAt: l.startedAt, finishedAt: l.finishedAt });
    workoutsByDay.set(l.epochDay, list);
  }
  const b = forDay({ day: today, today, now, p, a, weightKg, eaten: eaten.kcal, healthDays: s.data.healthDays, workoutsByDay });
  const [info, setInfo] = useState(false);

  return (
    <>
      <section class="card">
        <DeficitGauge b={b} onInfo={() => setInfo(true)} />
        <div class="totals">
          <div>
            <div class="name">Сожжено</div>
            <div class="num">{int(spent(b))} <span class="of">из {int(b.expectedSpend)}</span></div>
          </div>
          <div>
            <div class="name">Съедено</div>
            <div class="num">{int(b.eaten)} <span class="of">из {int(b.norm)}</span></div>
            {b.dayNorm.note && <div class="small muted">{b.dayNorm.note}</div>}
          </div>
        </div>
        <div class="divider" />
        <div class="macros">
          <Macro name="Белки" value={eaten.protein} of={a.proteinG} color="var(--protein)" />
          <Macro name="Жиры" value={eaten.fat} of={a.fatG} color="var(--fat)" />
          <Macro name="Углеводы" value={eaten.carbs} of={b.dayNorm.carbsG} color="var(--carbs)" />
        </div>
      </section>

      {backupDue(s) && <BackupNudge />}

      <div class="pair">
        <WaterCard s={s} today={today} norm={a.waterMl} />
        <WeightCard s={s} />
      </div>

      {info && (
        <Window title={b.gain ? "Профицит" : "Дефицит"} onClose={() => setInfo(false)}>
          <p>
            {b.gain
              ? "Профицит — сколько вы съели сверх того, что потратили. Для набора мышц нужен небольшой профицит каждый день."
              : "Дефицит — сколько калорий вы потратили сверх съеденного. Из него и складывается похудение: примерно 7 700 ккал на килограмм."}
          </p>
          <p>
            Потрачено считается так: обмен веществ в покое с полуночи до этого часа, плюс движение и тренировки. На айфоне браслет не
            подключается, поэтому движение берётся из анкеты.
          </p>
        </Window>
      )}
    </>
  );
}

function Macro({ name, value, of, color }: { name: string; value: number; of: number; color: string }) {
  const k = of > 0 ? Math.min(1, value / of) : 0;
  return (
    <div>
      <div class="name">{name}</div>
      <div class="val">{Math.round(value)} <span>/ {of} г</span></div>
      <div class="bar"><i style={{ width: `${k * 100}%`, background: color }} /></div>
    </div>
  );
}

function WaterCard({ s, today, norm }: { s: State; today: number; norm: number }) {
  const ml = waterFor(s, today);
  const n = Math.round(ml / 250);
  return (
    <section class="card">
      <div class="label" style={{ color: "var(--water)" }}><Icons.Drop /> <span class="muted">Вода</span></div>
      <div class="big" style={{ marginTop: 12 }}>{dec(ml / 1000)} <span class="of">л</span></div>
      <div class="muted">из {liters(norm)} · {n} {plural(n, "стакан", "стакана", "стаканов")}</div>
      <div class="bar"><i style={{ width: `${Math.min(1, ml / norm) * 100}%`, background: "var(--water)" }} /></div>
      <div class="row" style={{ marginTop: 16 }}>
        <button class="round" aria-label="Убрать стакан" onClick={() => removeLastGlass(today)} disabled={ml === 0}><Icons.Minus /></button>
        <button class="round water" aria-label="Выпил стакан воды" onClick={() => addGlass(today)}><Icons.Plus /></button>
      </div>
    </section>
  );
}

function WeightCard({ s }: { s: State }) {
  const list = [...s.data.weights].sort((a, b) => a.epochDay - b.epochDay || a.createdAt - b.createdAt);
  const last = list[list.length - 1];
  const first = list[0];
  return (
    <section class="card">
      <div class="label"><Icons.Scale /> Вес</div>
      {last ? (
        <>
          <div class="big" style={{ marginTop: 12 }}>{dec(last.kg, 1)} <span class="of">кг</span></div>
          <div class="muted">{shortDate(dateOf(last.epochDay))}</div>
          {first !== last && (
            <div class="muted small" style={{ marginTop: 6 }}>
              {last.kg - first.kg <= 0 ? "−" : "+"}{dec(Math.abs(last.kg - first.kg), 1)} кг с {shortDate(dateOf(first.epochDay))}
            </div>
          )}
        </>
      ) : (
        <p>Взвешиваний пока нет. Записывать вес можно будет во вкладке «Прогресс».</p>
      )}
    </section>
  );
}
