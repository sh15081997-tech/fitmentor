// «Главная» (ui/main/HomeTab.kt): today's balance, water, weight and the weekly backup reminder.
import { useState } from "preact/hooks";
import { forDay, spent } from "../calc/balance";
import type { AppWorkout } from "../calc/energy";
import { extra, isPregnant, planUnsafe, stateLabel, womanState } from "../calc/women";
import { baseAnalysis } from "../calc/nutrition";
import { dateOf, epochDay, longDate, shortDate } from "../dates";
import { dec, int, liters, plural } from "../format";
import {
  addGlass, analysisOf, backupDue, currentWeight, eatenFor, planOf, profileOf, removeLastGlass, useAppState, waterFor, type State,
} from "../store";
import { BackupNudge } from "./Backup";
import { DeficitGauge, EnoughGauge } from "./Gauge";
import { Icons } from "./icons";
import { Window } from "./kit";
import { changeLine } from "../calc/weight";
import { CycleCard } from "./Cycle";
import { RecoveryCard } from "./Recovery";
import { StepsCard } from "./steps/Steps";
import { RecordWeightDialog, WeightDialog } from "./weight/Weight";
import { TodayWorkoutCard, todayWorkout } from "./workouts/WorkoutsTab";
import { wvm } from "./workouts/vm";
import { reviewDue } from "../ai/correction";

export function Home({ onOpenProfile, onStart, onOpenWorkouts }: { onOpenProfile: () => void; onStart: () => void; onOpenWorkouts: () => void }) {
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
      {p ? <Today s={s} today={today} now={now} onOpenWorkouts={onOpenWorkouts} /> : <Welcome onOpenProfile={onOpenProfile} onStart={onStart} />}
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

const WEEKLY_HIDDEN = "weeklyNudgeHiddenUntil";

/** «Пора подвести итоги недели»: 7 days after the last review (or the plan start). «Позже» hides it for 2 days. */
function WeeklyNudge({ s, today, onOpen }: { s: State; today: number; onOpen: () => void }) {
  const [hiddenUntil, setHiddenUntil] = useState(() => Number(localStorage.getItem(WEEKLY_HIDDEN) ?? 0));
  const last = s.data.reviews.reduce<number | null>((m, r) => (m == null || r.createdAt > m ? r.createdAt : m), null);
  if (today < hiddenUntil || wvm.corr.kind !== "idle" || planUnsafe(profileOf(s), planOf(s)) || !reviewDue(planOf(s), last, today)) return null;
  const later = () => { localStorage.setItem(WEEKLY_HIDDEN, String(today + 2)); setHiddenUntil(today + 2); };
  return (
    <section class="card">
      <div class="label" style={{ color: "var(--protein)" }}><Icons.Sparkle /> <span class="muted">Раз в неделю</span></div>
      <h2 style={{ marginTop: 10 }}>Пора подвести итоги недели</h2>
      <p>Взвесьтесь и нажмите «Скорректировать план» — ИИ учтёт вашу неделю и подстроит план и нормы.</p>
      <div class="actions">
        <button class="btn" onClick={() => { wvm.go({ name: "weekly" }); onOpen(); }}><Icons.Sparkle /> Подвести итоги</button>
        <button class="btn text" onClick={later}>Позже</button>
      </div>
    </section>
  );
}

function Today({ s, today, now, onOpenWorkouts }: { s: State; today: number; now: Date; onOpenWorkouts: () => void }) {
  const tw = todayWorkout();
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
  const care = isPregnant(p) || (womanState(p) === "BREASTFEEDING" && b.goal === 0);

  return (
    <>
      <section class="card">
        {care ? <EnoughGauge b={b} onInfo={() => setInfo(true)} /> : <DeficitGauge b={b} onInfo={() => setInfo(true)} />}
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

      {tw && <TodayWorkoutCard title={tw.title} details={tw.details} done={tw.done} onClick={onOpenWorkouts} />}

      <RecoveryCard />
      <CycleCard />

      {backupDue(s) && <BackupNudge />}
      <WeeklyNudge s={s} today={today} onOpen={onOpenWorkouts} />

      <div class="pair">
        <WaterCard s={s} today={today} norm={a.waterMl} />
        <WeightCard s={s} />
      </div>

      <StepsCard s={s} />

      {info && (
        <Window title={care ? "Энергия за день" : b.gain ? "Профицит" : "Дефицит"} onClose={() => setInfo(false)}>
          {!care && <p>
            {b.gain
              ? "Профицит — сколько вы съели сверх того, что потратили. Для набора мышц нужен небольшой профицит каждый день."
              : "Дефицит — сколько калорий вы потратили сверх съеденного. Из него и складывается похудение: примерно 7 700 ккал на килограмм."}
          </p>}
          {extra(p).kcal > 0 && <p>{stateLabel(p)}: в расход и норму уже включены {extra(p).kcal} ккал для малыша. Старайтесь есть не меньше нормы.</p>}
          <p>
            Потрачено считается так: обмен веществ в покое с полуночи до этого часа, плюс движение и тренировки. На айфоне браслет не
            подключается: движение считается по шагам, если вы их записали (карточка «Шаги сегодня»), а обычный расход — по анкете.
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
        <button class="round water" aria-label={profileOf(s)?.sex === "FEMALE" ? "Выпила стакан воды" : "Выпил стакан воды"} onClick={() => addGlass(today)}><Icons.Plus /></button>
      </div>
    </section>
  );
}

/** Current weight; tap — the weight window, «+» — record a weigh-in (HomeTab WeightTile). */
function WeightCard({ s }: { s: State }) {
  const [open, setOpen] = useState<null | "view" | "record">(null);
  const p = profileOf(s)!;
  const list = [...s.data.weights].sort((a, b) => a.epochDay - b.epochDay || a.createdAt - b.createdAt);
  const last = list[list.length - 1];
  const hint = changeLine(s.data.weights);
  return (
    <>
    <section class="card tappable" onClick={() => setOpen("view")}>
      <div class="label"><Icons.Scale /> Вес</div>
      <div class="big" style={{ marginTop: 12 }}>{dec(last?.kg ?? currentWeight(s, p), 1)} <span class="of">кг</span></div>
      <div class="muted small">{last ? shortDate(dateOf(last.epochDay)) : "из анкеты"}</div>
      <div class="muted small" style={{ marginTop: 6 }}>{hint ?? "Нажмите «+», чтобы записать вес"}</div>
      <div class="row" style={{ marginTop: 12 }}>
        <button class="round accent-solid" aria-label="Записать вес" onClick={(e) => { e.stopPropagation(); setOpen("record"); }}><Icons.Plus /></button>
      </div>
    </section>
    {open === "view" && <WeightDialog onClose={() => setOpen(null)} />}
    {open === "record" && <RecordWeightDialog onClose={() => setOpen(null)} />}
    </>
  );
}
