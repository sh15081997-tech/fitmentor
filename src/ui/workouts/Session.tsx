// A workout step by step (ui/workouts/SessionScreen.kt): warm-up with a timer, each exercise set by set with
// a rest timer between sets, cool-down, and the finish window with «how hard was it».
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { PlanExercise, PlanWorkout } from "../../model";
import { MUSCLE_LABEL, muscleOf, needsWeight, photoEntry, useCatalog, type Catalog } from "../../workouts/catalog";
import { keepScreenOn, unlockAudio } from "../../workouts/feedback";
import {
  clock, formatWeight, isCounted, isTimed, minutesIn, movesIn, repsWord, setCounts, setTarget, type ActiveWorkout,
} from "../../workouts/schedule";
import { Icons } from "../icons";
import { RecoveryWarmup } from "../Recovery";
import { Window } from "../kit";
import { MotionFigure } from "../../motion/MotionFigure";
import { moveFor } from "../../workouts/safety";
import { BodyFigure, ExercisePhoto, ExerciseViewer, PlanExerciseVisual, ProgressRing, isWoman } from "./Visuals";
import { useWvm } from "./vm";

/** Redraws every [ms] while [on]. */
function useNow(on = true, ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

export function SessionScreen() {
  const vm = useWvm();
  const cat = useCatalog();
  const a = vm.active;
  const [list, setList] = useState(false);
  const [finish, setFinish] = useState(false);
  const now = useNow(true, 1000);

  useEffect(() => {
    keepScreenOn(true);
    document.body.classList.add("in-session");
    return () => { keepScreenOn(false); document.body.classList.remove("in-session"); };
  }, []);
  useEffect(() => { if (!a) vm.go({ name: "overview" }); }, [a]);
  if (!a) return null;

  const w = vm.workoutAt(a.phaseIndex, a.workoutIndex);
  if (!w) return <div class="screen"><p>План изменился — эта тренировка больше не найдена.</p><button class="btn" onClick={() => vm.discardSession()}>Закрыть</button></div>;
  const n = a.exercises.length;
  const label = a.step === 0 ? "Разминка" : a.step > n ? "Заминка" : `Упражнение ${a.step} из ${n}`;

  let body: ComponentChildren;
  if (a.step === 0) {
    body = (
      <TimerStep key="warm" before={<RecoveryWarmup />} text={w.warmup} sub="Разогрейте суставы перед нагрузкой" main="Разминка готова" second="Пропустить разминку"
        onMain={() => vm.nextStep()} onSecond={() => vm.nextStep()} onEnd={vm.signalTimerEnd} />
    );
  } else if (a.step > n) {
    const [d, t] = setCounts(a);
    body = (
      <TimerStep key="cool" text={w.cooldown} sub={d >= t ? "Все подходы выполнены" : `Подходов выполнено: ${d} из ${t}`} main="Завершить тренировку" second="Назад"
        onMain={() => setFinish(true)} onSecond={vm.stepBack} onEnd={vm.signalTimerEnd} />
    );
  } else if (vm.restEndsAt != null) {
    body = <RestStep a={a} w={w} cat={cat} />;
  } else {
    const ei = a.step - 1;
    const si = a.exercises[ei].sets.findIndex((s) => !s.done);
    body = <ExerciseStep key={`${ei}-${si}`} a={a} w={w} ei={ei} cat={cat} />;
  }

  return (
    <div class="screen session">
      <div class="sess-top">
        <button class="btn text small" onClick={() => vm.go({ name: "overview" })}><Icons.ChevronDown /> Свернуть</button>
        <div class="segs" aria-hidden="true">
          {Array.from({ length: n + 2 }, (_, i) => {
            const done = i < a.step || (i >= 1 && i <= n && a.exercises[i - 1].sets.every((s) => s.done));
            return <i class={i === a.step ? "cur" : done ? "done" : ""} style={{ flexGrow: i === 0 || i === n + 1 ? 0.7 : 1 }} />;
          })}
        </div>
        <button class="round small" aria-label="Все упражнения" onClick={() => setList(true)}><Icons.List /></button>
      </div>
      <div class="sess-label">
        <span>{label}</span>
        <span class="sess-clock"><Icons.Clock /> {clock((now - a.startedAt) / 1000)}</span>
      </div>
      {body}
      {list && <StepList a={a} w={w} onClose={() => setList(false)} />}
      {finish && <FinishDialog a={a} onClose={() => setFinish(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- warm-up / cool-down

function TimerStep({ text, sub, main, second, onMain, onSecond, onEnd, before }: {
  before?: ComponentChildren;
  text: string; sub: string; main: string; second: string; onMain: () => void; onSecond: () => void; onEnd: () => void;
}) {
  const total = minutesIn(text) * 60;
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [left, setLeft] = useState<number>(total * 1000); // ms left while paused / before start
  const [over, setOver] = useState(false);
  const [checked, setChecked] = useState<number[]>([]);
  const now = useNow(endsAt != null);
  const remaining = endsAt != null ? Math.max(0, endsAt - now) : left;
  useEffect(() => {
    if (endsAt == null) return;
    const t = setTimeout(() => { setEndsAt(null); setLeft(0); setOver(true); onEnd(); }, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(t);
  }, [endsAt]);
  const moves = movesIn(text);
  const started = endsAt != null || left < total * 1000;

  return (
    <>
      <div class="sess-body">
        {before}
        <div class="center-col">
          <ProgressRing progress={over ? 1 : 1 - remaining / (total * 1000)} size={190} stroke={12}>
            <b class="ring-time">{over ? "Время вышло" : clock(Math.ceil(remaining / 1000))}</b>
            {!over && <small>из {clock(total)}</small>}
          </ProgressRing>
          {!over && (
            endsAt != null
              ? <button class="pill" onClick={() => { setLeft(remaining); setEndsAt(null); }}><Icons.Pause /> Пауза</button>
              : <button class="pill" onClick={() => { unlockAudio(); setEndsAt(Date.now() + left); }}><Icons.Play /> {started ? "Продолжить" : "Запустить таймер"}</button>
          )}
        </div>
        <section class="card">
          {moves.length ? (
            <ul class="moves">
              {moves.map((m, i) => {
                const on = checked.includes(i);
                return (
                  <li>
                    <button class={on ? "on" : ""} aria-pressed={on} onClick={() => setChecked(on ? checked.filter((x) => x !== i) : [...checked, i])}>
                      <i>{on && <Icons.Check />}</i><span>{m}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p class="body">{text}</p>}
        </section>
      </div>
      <Footer sub={sub} main={main} onMain={onMain} second={[[second, onSecond]]} />
    </>
  );
}

function Footer({ sub, main, mainIcon, onMain, second }: {
  sub?: string; main: string; mainIcon?: ComponentChildren; onMain: () => void; second: [string, () => void][];
}) {
  return (
    <div class="sess-foot">
      {sub && <p class="small center">{sub}</p>}
      <button class="btn wide" onClick={onMain}>{mainIcon} {main}</button>
      <div class="foot-row">{second.map(([t, f]) => <button class="btn text" onClick={f}>{t}</button>)}</div>
    </div>
  );
}

// ---------------------------------------------------------------- exercise

const stepWeight = (w: string, dir: number) => {
  const v = Number(w.replace(",", ".")) || 0;
  const d = (dir > 0 ? v >= 20 : v > 20) ? 2.5 : 1;
  return formatWeight(Math.max(0, Math.round((v + dir * d) * 10) / 10));
};

function ExerciseStep({ a, w, ei, cat }: { a: ActiveWorkout; w: PlanWorkout; ei: number; cat: Catalog }) {
  const vm = useWvm();
  const e: PlanExercise | undefined = w.exercises[ei];
  const ex = a.exercises[ei];
  const si = ex.sets.findIndex((s) => !s.done);
  const t = setTarget(e?.reps ?? "");
  const [count, setCount] = useState(t.reps);
  const [weight, setWeight] = useState(si >= 0 ? ex.sets[si].weightKg : "");
  const [showWeight, setShowWeight] = useState(() => (e ? needsWeight(e, cat) : false) || weight !== "");
  const [viewer, setViewer] = useState(false);
  const running = vm.setEndsAt != null;
  const paused = vm.setPausedLeft != null;
  const now = useNow(running);
  if (!e) return <Footer main="Дальше" onMain={vm.nextStep} second={[["Назад", vm.stepBack]]} />;
  const entry = photoEntry(e, cat);
  const move = moveFor(e, cat);
  const m = muscleOf(e, cat);
  const left = running ? Math.max(0, vm.setEndsAt! - now) : paused ? vm.setPausedLeft! : t.seconds * 1000;

  let footer: ComponentChildren;
  if (si < 0) {
    footer = <Footer sub="Все подходы выполнены" main="Дальше" onMain={vm.nextStep} second={[["Назад", vm.stepBack]]} />;
  } else if (isTimed(t) && (running || paused)) {
    const done = Math.round((t.seconds * 1000 - left) / 1000);
    footer = <Footer main="Закончить подход раньше" onMain={() => vm.completeSet(ei, `${done} сек`, weight)} second={[["Назад", vm.stepBack], ["Пропустить упражнение", vm.nextStep]]} />;
  } else if (isTimed(t)) {
    footer = <Footer main="Начать подход" mainIcon={<Icons.Play />} onMain={() => vm.startSetTimer(t.seconds)} second={[["Назад", vm.stepBack], ["Пропустить упражнение", vm.nextStep]]} />;
  } else {
    const reps = isCounted(t) ? `${count}${t.suffix ? ` ${t.suffix}` : ""}` : e.reps;
    footer = <Footer main="Подход сделан" mainIcon={<Icons.Check />} onMain={() => vm.completeSet(ei, reps, weight)} second={[["Назад", vm.stepBack], ["Пропустить упражнение", vm.nextStep]]} />;
  }

  return (
    <>
      <div class="sess-body">
        <div class="sess-visual">
          {move ? <MotionFigure move={move} woman={isWoman()} animate aspect={1.6} label={e.name} /> : entry ? <ExercisePhoto entry={entry} /> : <BodyFigure muscles={[m]} />}
          <button class="round small info-btn" aria-label="Как выполнять" onClick={() => setViewer(true)}><Icons.Info /></button>
        </div>
        <h2 class="sess-name">{e.name}</h2>
        <p class="muted center small">{MUSCLE_LABEL[m]}{e.restSec > 0 ? ` · отдых ${clock(e.restSec)}` : ""}</p>
        <div class="set-dots" aria-hidden="true">{ex.sets.map((s, i) => <i class={s.done ? "done" : i === si ? "cur" : ""} />)}</div>
        {si >= 0 && <p class="center"><b>Подход {si + 1} из {ex.sets.length}</b></p>}

        {si >= 0 && isTimed(t) && (
          <div class="center-col">
            <ProgressRing progress={1 - left / (t.seconds * 1000)} size={210} stroke={12}>
              <b class="ring-time">{clock(Math.ceil(left / 1000))}</b>
              <small>из {clock(t.seconds)}</small>
            </ProgressRing>
            {running && <button class="pill" onClick={vm.pauseSetTimer}><Icons.Pause /> Пауза</button>}
            {paused && <button class="pill" onClick={vm.resumeSetTimer}><Icons.Play /> Продолжить</button>}
            <p class="muted small center">Когда время выйдет, прозвучит короткий сигнал</p>
          </div>
        )}
        {si >= 0 && isCounted(t) && (
          <div class="counter-big">
            <button class="round big-btn" aria-label="Меньше" onClick={() => setCount(Math.max(0, count - 1))}><Icons.Minus /></button>
            <div class="center"><b class="big-num">{count}</b><small>{repsWord(count)}{t.suffix ? ` ${t.suffix}` : ""} · план {e.reps}</small></div>
            <button class="round big-btn" aria-label="Больше" onClick={() => setCount(count + 1)}><Icons.Plus /></button>
          </div>
        )}
        {si >= 0 && !isTimed(t) && !isCounted(t) && <p class="center big-text">{e.reps}</p>}

        {si >= 0 && (showWeight ? (
          <div class="weight-row">
            <span>Вес</span>
            <button class="round small" aria-label="Легче" onClick={() => setWeight(stepWeight(weight, -1))}><Icons.Minus /></button>
            <input inputMode="decimal" value={weight.replace(".", ",")} aria-label="Вес, кг"
              onInput={(ev) => setWeight((ev.target as HTMLInputElement).value.replace(",", ".").replace(/[^\d.]/g, ""))} />
            <button class="round small" aria-label="Тяжелее" onClick={() => setWeight(stepWeight(weight, 1))}><Icons.Plus /></button>
            <span>кг</span>
          </div>
        ) : <button class="btn text center-btn" onClick={() => setShowWeight(true)}>Указать вес</button>)}
      </div>
      {footer}
      {viewer && <ExerciseViewer e={e} cat={cat} onClose={() => setViewer(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- rest

function RestStep({ a, w, cat }: { a: ActiveWorkout; w: PlanWorkout; cat: Catalog }) {
  const vm = useWvm();
  const now = useNow();
  const [total] = useState(() => Math.max(1, (vm.restEndsAt ?? Date.now()) - Date.now()));
  const left = Math.max(0, (vm.restEndsAt ?? now) - now);
  const ei = a.step - 1;
  const ex = a.exercises[ei];
  const done = ex.sets.filter((s) => s.done).length;
  const sameExercise = done > 0;
  const next = w.exercises[ei];
  return (
    <>
      <div class="sess-body">
        <p class="center muted">{sameExercise ? `Подход ${done} из ${ex.sets.length} сделан` : "Упражнение сделано"}</p>
        <h2 class="center">Отдых</h2>
        <div class="center-col">
          <ProgressRing progress={left / Math.max(total, left)} size={236} stroke={12} color="var(--water)">
            <b class="ring-time">{clock(Math.ceil(left / 1000))}</b>
            <small>из {clock(Math.round(Math.max(total, left) / 1000))}</small>
          </ProgressRing>
          <div class="pills">
            <button class="pill" onClick={() => vm.addRest(15)}><Icons.Plus /> 15 с</button>
            <button class="pill" onClick={() => vm.skipRest()}>Пропустить</button>
          </div>
        </div>
        {next && (
          <section class="card next-card">
            <PlanExerciseVisual e={next} cat={cat} size={64} />
            <span class="grow">
              <small class="muted">Дальше</small>
              <b>{sameExercise ? `Подход ${done + 1} из ${ex.sets.length}` : next.name}</b>
              <small>{sameExercise ? `${next.name}, ${next.reps}` : `${next.sets} × ${next.reps}`}</small>
            </span>
          </section>
        )}
        <p class="muted small center">Когда отдых закончится, прозвучит тихий сигнал</p>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- list & finish

function StepList({ a, w, onClose }: { a: ActiveWorkout; w: PlanWorkout; onClose: () => void }) {
  const vm = useWvm();
  const [cancel, setCancel] = useState(false);
  const n = a.exercises.length;
  const go = (i: number) => { vm.goTo(i); onClose(); };
  if (cancel) {
    return (
      <Window title="Отменить тренировку?" onClose={() => setCancel(false)} actions={
        <>
          <button class="btn secondary" onClick={() => setCancel(false)}>Нет</button>
          <button class="btn danger-solid" onClick={() => vm.discardSession()}>Отменить тренировку</button>
        </>
      }>
        <p>Отметки подходов не сохранятся.</p>
      </Window>
    );
  }
  return (
    <Window title="Тренировка" onClose={onClose}>
      <div class="step-list">
        <button class={a.step === 0 ? "cur" : ""} onClick={() => go(0)}><span class="grow">Разминка</span></button>
        {a.exercises.map((ex, i) => {
          const d = ex.sets.filter((s) => s.done).length;
          return (
            <button class={a.step === i + 1 ? "cur" : ""} onClick={() => go(i + 1)}>
              <span class="grow">{w.exercises[i]?.name ?? ex.name}</span>
              <small class={d === ex.sets.length ? "ok" : ""}>{d} из {ex.sets.length}</small>
            </button>
          );
        })}
        <button class={a.step === n + 1 ? "cur" : ""} onClick={() => go(n + 1)}><span class="grow">Заминка</span></button>
      </div>
      <button class="btn text danger wide" onClick={() => setCancel(true)}>Отменить тренировку без сохранения</button>
    </Window>
  );
}

const RATINGS = ["Очень легко", "Легко", "Нормально", "Тяжело", "Очень тяжело"];

function FinishDialog({ a, onClose }: { a: ActiveWorkout; onClose: () => void }) {
  const vm = useWvm();
  const [rating, setRating] = useState(3);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [d, t] = setCounts(a);
  return (
    <Window title="Завершить тренировку" onClose={onClose} actions={
      <>
        <button class="btn secondary" onClick={onClose}>Продолжить</button>
        <button class="btn" disabled={busy} onClick={() => { setBusy(true); void vm.finishSession(rating, comment); }}>Сохранить</button>
      </>
    }>
      <p>Выполнено подходов: <b>{d} из {t}</b></p>
      <p class="label">Насколько тяжело было?</p>
      <div class="rating-pills">
        {RATINGS.map((r, i) => <button class={`chip${rating === i + 1 ? " on" : ""}`} aria-pressed={rating === i + 1} onClick={() => setRating(i + 1)}>{r}</button>)}
      </div>
      <label class="field">
        <span class="lbl">Комментарий (необязательно)</span>
        <textarea value={comment} placeholder="Например: болело плечо на жиме" onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)} />
      </label>
      <p class="muted small">Оценка и комментарий помогут ИИ при недельной корректировке.</p>
    </Window>
  );
}
