// The whole plan, one workout (with exercise editing) and the history (ui/workouts/PlanScreens.kt, WorkoutEditor.kt).
import { useRef, useState } from "preact/hooks";
import { dateOf, epochDay, shortDate } from "../../dates";
import { plural } from "../../format";
import type { PlanExercise, WorkoutPlan, WorkoutResult } from "../../model";
import { getState, planOf, profileOf, useAppState } from "../../store";
import {
  MUSCLE_LABEL, guessMuscle, muscleOf, muscleShort, phaseColor, useCatalog, workoutMuscles, type Catalog, type Muscle,
} from "../../workouts/catalog";
import { DAY_FULL, DAY_SHORT, dayKey, exercisesFor, phaseIndexForWeek, totalWeeks, weekOf } from "../../workouts/schedule";
import { Page } from "../food/parts";
import { RecoveryWarmup } from "../Recovery";
import { Icons } from "../icons";
import { Window } from "../kit";
import { unsuitable } from "../../workouts/safety";
import { WOMEN } from "../../workouts/women";
import { workoutZones, zoneName } from "../../workouts/zones";
import { toPlan } from "./toPlan";
import { ExerciseViewer, MuscleTile, PlanExerciseVisual, isWoman } from "./Visuals";
import { useWvm, type Route } from "./vm";

// ---------------------------------------------------------------- whole plan

export function FullPlanScreen({ plan }: { plan: WorkoutPlan }) {
  const vm = useWvm();
  const today = epochDay();
  const current = phaseIndexForWeek(plan, weekOf(plan, today));
  const [open, setOpen] = useState<number[]>(current != null ? [current] : []);
  return (
    <Page title={plan.title} onBack={() => vm.go({ name: "overview" })}>
      <section class="card">
        <h2>О программе</h2>
        <p class="body">{plan.overview}</p>
        <p class="small">Всего {totalWeeks(plan)} недель, {plan.phases.length} фаз(ы). Дни: {(plan.trainingDays ?? []).map((d) => DAY_SHORT[d - 1]).join(", ")}</p>
      </section>
      {plan.phases.map((ph, i) => {
        const isOpen = open.includes(i);
        return (
          <section class={`card phase${i === current ? " soft" : ""}`}>
            <button class="phase-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? open.filter((x) => x !== i) : [...open, i])}>
              <i class="phase-ring" style={{ borderColor: phaseColor(ph) }} />
              <span class="grow">
                <b>Фаза {i + 1}: {ph.name}</b>
                <small>Недели {ph.weekStart}–{ph.weekEnd}{ph.effort ? ` · усилие ${ph.effort}` : ""} · {ph.workouts.length} трен./нед.</small>
              </span>
              {i === current && <span class="accent-label">Текущая</span>}
              <Icons.ChevronDown class={`chev${isOpen ? " up" : ""}`} />
            </button>
            {isOpen && (
              <div class="phase-body">
                <p class="body">{ph.focus}</p>
                <p class="small">Прогрессия: {ph.progression}</p>
                {[...ph.workouts].sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((w) => {
                  const wi = ph.workouts.indexOf(w);
                  return (
                    <button class="phase-w" onClick={() => vm.go({ name: "detail", pi: i, wi, day: today })}>
                      <b>{DAY_SHORT[w.dayOfWeek - 1]} — {w.title}</b>
                      <small>{w.location} · {w.durationMin} мин · ~{w.kcal} ккал · {w.exercises.length} упр.</small>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
      {(plan.generalTips?.length ?? 0) > 0 && (
        <section class="card">
          <h2>Общие советы</h2>
          <ul class="tips">{plan.generalTips!.map((t) => <li>{t}</li>)}</ul>
        </section>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- one workout

export function WorkoutDetailScreen({ route }: { route: Extract<Route, { name: "detail" }> }) {
  const s = useAppState();
  const vm = useWvm();
  const cat = useCatalog();
  const [confirm, setConfirm] = useState(false);
  const p = planOf(s);
  const phase = p?.phases[route.pi];
  const w0 = phase?.workouts[route.wi];
  if (!p || !phase || !w0) return <Page title="Тренировка" onBack={() => vm.go({ name: "overview" })}><p>Тренировка не найдена.</p></Page>;
  // The exercises of this day (edited «только в этот день») or the phase's.
  const w = { ...w0, exercises: exercisesFor(p, route.pi, route.wi, route.day) };
  const start = () => {
    const day = Math.min(route.day, epochDay());
    vm.startSession({ phaseIndex: route.pi, workoutIndex: route.wi, workout: w }, day, weekOf(p, day));
  };

  return (
    <Page title={w.title} onBack={() => vm.go({ name: "overview" })}>
      <p class="lead">{DAY_FULL[w.dayOfWeek - 1]} · {w.location} · {w.durationMin} мин · ~{w.kcal} ккал<br /><span class="muted small">Фаза: {phase.name}</span></p>
      <button class="btn wide" onClick={() => (vm.active ? setConfirm(true) : start())}><Icons.Play /> Начать тренировку</button>
      <RecoveryWarmup />
      <TargetMuscles exercises={w.exercises} cat={cat} />
      <section class="card"><h2>Разминка</h2><p class="body">{w.warmup}</p></section>
      <EditableExerciseList plan={p} pi={route.pi} wi={route.wi} day={route.day} exercises={w.exercises} cat={cat}
        onEdit={(forPhase, change) => void vm.editExercises(route.pi, route.wi, route.day, forPhase, change)} />
      <section class="card"><h2>Заминка</h2><p class="body">{w.cooldown}</p></section>
      <section class="card"><h2>Как прогрессировать в этой фазе</h2><p class="body">{phase.progression}</p></section>
      {confirm && (
        <Window title="Начать заново?" onClose={() => setConfirm(false)} actions={
          <>
            <button class="btn secondary" onClick={() => setConfirm(false)}>Отмена</button>
            <button class="btn" onClick={() => { setConfirm(false); start(); }}>Начать новую</button>
          </>
        }>
          <p>Есть незавершённая тренировка. Если начать новую, её результаты не сохранятся.</p>
        </Window>
      )}
    </Page>
  );
}

/** «Целевые мышцы»: figure tiles of the groups this workout trains. */
function TargetMuscles({ exercises, cat }: { exercises: PlanExercise[]; cat: Catalog }) {
  const woman = isWoman();
  const muscles: string[] = woman ? workoutZones(exercises, cat) : workoutMuscles(exercises, cat);
  if (!muscles.length) return null;
  return (
    <>
      <h2 class="sub-title">{woman ? "Зоны внимания" : "Целевые мышцы"}</h2>
      <div class="scroller target-muscles">
        {muscles.map((m) => <span class="tm"><MuscleTile group={m} size={56} /><b>{woman ? zoneName(m) : muscleShort(m as Muscle)}</b></span>)}
      </div>
    </>
  );
}

interface PendingEdit { title: string; change: (l: PlanExercise[]) => PlanExercise[] }

/**
 * The exercise list of a workout: picture, «3 × 12», menu «•••» (заменить / удалить), a handle to drag up or
 * down, «Добавить упражнение». Each change asks: only this day or the whole phase.
 */
function EditableExerciseList({ plan, pi, wi, day, exercises, cat, onEdit }: {
  plan: WorkoutPlan; pi: number; wi: number; day: number; exercises: PlanExercise[]; cat: Catalog;
  onEdit: (forPhase: boolean, change: (l: PlanExercise[]) => PlanExercise[]) => void;
}) {
  const [pending, setPending] = useState<PendingEdit | null>(null);
  const [viewer, setViewer] = useState<PlanExercise | null>(null);
  const [picker, setPicker] = useState<number | null>(null); // -1 = add, else index to replace
  const [menu, setMenu] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ i: number; dy: number } | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const phase = plan.phases[pi];
  const edited = !!plan.dayOverrides?.[dayKey(day, pi, wi)];

  const onDown = (i: number, e: PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture?.(e.pointerId);
    setDrag({ i, dy: 0 });
    const move = (ev: PointerEvent) => setDrag({ i, dy: ev.clientY - startY });
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      const h = rows.current[i]?.offsetHeight || 1;
      const to = Math.min(exercises.length - 1, Math.max(0, i + Math.round((ev.clientY - startY) / h)));
      setDrag(null);
      if (to !== i && ev.type === "pointerup") {
        setPending({ title: `Переставить «${exercises[i].name}»`, change: (l) => { const c = [...l]; c.splice(to, 0, c.splice(i, 1)[0]); return c; } });
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  return (
    <>
      <div class="ex-head">
        <h2 class="sub-title grow">{exercises.length} {plural(exercises.length, "упражнение", "упражнения", "упражнений")}</h2>
        {edited && <span class="accent-label">изменено на этот день</span>}
      </div>
      <section class="card ex-list">
        {exercises.map((e, i) => (
          <div class={`ex-row${drag?.i === i ? " dragging" : ""}`} ref={(el) => { rows.current[i] = el; }}
            style={drag?.i === i ? { transform: `translateY(${drag.dy}px)` } : undefined}>
            <button class="ex-main" onClick={() => setViewer(e)}>
              <PlanExerciseVisual e={e} cat={cat} size={68} />
              <span class="grow"><b>{e.name}</b><small>{e.sets} × {e.reps}{e.weightKg > 0 ? ` · ${String(e.weightKg).replace(".", ",")} кг` : ""}</small></span>
            </button>
            <span class="menu-anchor">
              <button class="round tiny plain" aria-label={`Действия: ${e.name}`} onClick={() => setMenu(menu === i ? null : i)}>•••</button>
              {menu === i && (
                <>
                  <div class="menu-scrim" onClick={() => setMenu(null)} />
                  <div class="menu" role="menu">
                    <button role="menuitem" onClick={() => { setMenu(null); setPicker(i); }}>Заменить</button>
                    <button role="menuitem" onClick={() => {
                      setMenu(null);
                      setPending({ title: `Удалить «${e.name}»`, change: (l) => l.filter((_, j) => j !== i) });
                    }}>Удалить</button>
                  </div>
                </>
              )}
            </span>
            <span class="drag-handle" aria-label={`Перетащить: ${e.name}`} onPointerDown={(ev) => onDown(i, ev as PointerEvent)}><Icons.List /></span>
          </div>
        ))}
        <button class="ex-add" onClick={() => setPicker(-1)}>
          <span class="plus"><Icons.Plus /></span>
          <span>Добавить упражнение</span>
        </button>
      </section>

      {viewer && <ExerciseViewer e={viewer} cat={cat} onClose={() => setViewer(null)} />}
      {picker != null && (
        <ExercisePicker plan={plan} cat={cat} replacing={picker >= 0 ? exercises[picker] : null} onClose={() => setPicker(null)} onPick={(chosen) => {
          const idx = picker;
          setPicker(null);
          if (idx < 0) setPending({ title: `Добавить «${chosen.name}»`, change: (l) => [...l, chosen] });
          else {
            const old = exercises[idx];
            // A replacement keeps the sets, reps and rest of the old exercise.
            setPending({
              title: `Заменить «${old.name}» на «${chosen.name}»`,
              change: (l) => l.map((x, j) => (j === idx ? { ...chosen, sets: old.sets, reps: old.reps, restSec: old.restSec } : x)),
            });
          }
        }} />
      )}
      {pending && (
        <Window title={pending.title} onClose={() => setPending(null)} actions={
          <div class="col-actions">
            <button class="btn wide" onClick={() => { onEdit(false, pending.change); setPending(null); }}>Только в этот день ({shortDate(dateOf(day))})</button>
            <button class="btn secondary wide accent-text" onClick={() => { onEdit(true, pending.change); setPending(null); }}>Во всей фазе «{phase?.name ?? ""}»</button>
          </div>
        }>
          <p>Где изменить?</p>
          <p class="small">«Во всей фазе» — изменится эта тренировка во все недели фазы{phase ? ` (недели ${phase.weekStart}–${phase.weekEnd})` : ""}.</p>
        </Window>
      )}
    </>
  );
}

/** Pick an exercise: the ones from this plan (Russian names), or type your own. */
function ExercisePicker({ plan, cat, replacing, onPick, onClose }: {
  plan: WorkoutPlan; cat: Catalog; replacing: PlanExercise | null; onPick: (e: PlanExercise) => void; onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const seen = new Set<string>();
  const all = plan.phases.flatMap((ph) => ph.workouts.flatMap((w) => w.exercises)).filter((e) => !seen.has(e.name.toLowerCase()) && !!seen.add(e.name.toLowerCase()));
  const woman = isWoman();
  const profile = profileOf(getState());
  if (woman) for (const w of WOMEN) if (!seen.has(w.ru.toLowerCase()) && !unsuitable(profile, toPlan(w), cat)) { seen.add(w.ru.toLowerCase()); all.push(toPlan(w)); }
  const same = replacing ? muscleOf(replacing, cat) : null;
  const query = q.trim().toLowerCase();
  const list = all
    .filter((e) => e.name !== replacing?.name)
    .filter((e) => !query || e.name.toLowerCase().includes(query))
    .sort((a, b) => Number(same != null && muscleOf(b, cat) === same) - Number(same != null && muscleOf(a, cat) === same));
  const custom = q.trim() && !list.some((e) => e.name.toLowerCase() === query);
  return (
    <Window title={replacing ? "Заменить упражнение" : "Добавить упражнение"} onClose={onClose} actions={<button class="btn secondary wide" onClick={onClose}>Отмена</button>}>
      <div class="search"><Icons.Search /><input type="search" value={q} placeholder="Поиск или своё упражнение" onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
      {custom && (
        <button class="pick-row custom" onClick={() => onPick({
          name: q.trim(), sets: 3, reps: "12", weightKg: 0, restSec: 60, kcal: 20, technique: "", notes: "", catalogId: 0, muscle: guessMuscle(q),
        })}>
          <Icons.Plus /> <span>Своё: «{q.trim()}» — 3 × 12</span>
        </button>
      )}
      {same && !query && <p class="small">Сначала — упражнения на ту же группу: {MUSCLE_LABEL[same].toLowerCase()}.</p>}
      <div class="pick-list">
        {list.slice(0, woman ? 90 : 40).map((e) => (
          <button class="pick-row" onClick={() => onPick(e)}>
            <PlanExerciseVisual e={e} cat={cat} size={48} />
            <span class="grow"><b>{e.name}</b><small>{MUSCLE_LABEL[muscleOf(e, cat)]}</small></span>
          </button>
        ))}
      </div>
      {!list.length && !query && <p class="small">В плане пока нет других упражнений — впишите название, чтобы добавить своё.</p>}
    </Window>
  );
}

// ---------------------------------------------------------------- history

export function HistoryScreen() {
  const s = useAppState();
  const vm = useWvm();
  const [open, setOpen] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<number | null>(null);
  const logs = [...s.data.workoutLogs].sort((a, b) => b.epochDay - a.epochDay || b.startedAt - a.startedAt);
  const total = logs.reduce((a, l) => a + l.kcal, 0);
  return (
    <Page title="История тренировок" onBack={() => vm.go({ name: "overview" })}>
      {!logs.length && <section class="card"><p class="body">Пока нет завершённых тренировок.</p></section>}
      {logs.length > 0 && <p class="lead">Всего: {logs.length} {plural(logs.length, "тренировка", "тренировки", "тренировок")}, ~{total} ккал</p>}
      {logs.map((l) => {
        let r: WorkoutResult | null = null;
        try { r = JSON.parse(l.json); } catch { r = null; }
        const minutes = Math.floor((l.finishedAt - l.startedAt) / 60_000);
        const isOpen = open === l.id;
        return (
          <section class="card hist">
            <button class="hist-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.id)}>
              <b>{shortDate(dateOf(l.epochDay))} — {l.title}</b>
              <small>Неделя {l.week} · {minutes} мин · подходов {l.setsDone}/{l.setsTotal} · ~{l.kcal} ккал{r?.rating ? ` · тяжесть ${r.rating}/5` : ""}</small>
            </button>
            {isOpen && (
              <div class="hist-body">
                {r?.exercises.map((ex) => (
                  <div class="hist-ex">
                    <b>{ex.name}</b>
                    <small>{ex.sets.map((st, i) => `${i + 1}) ${st.reps.trim() || "—"}${st.weightKg.trim() ? ` × ${st.weightKg} кг` : ""}${st.done ? "" : " (пропущен)"}`).join("   ")}</small>
                  </div>
                ))}
                {r?.comment?.trim() && <div class="hist-ex"><small>Комментарий: {r.comment}</small></div>}
                <button class="btn text danger" onClick={() => setToDelete(l.id)}>Удалить запись</button>
              </div>
            )}
          </section>
        );
      })}
      {toDelete != null && (
        <Window title="Удалить тренировку?" onClose={() => setToDelete(null)} actions={
          <>
            <button class="btn secondary" onClick={() => setToDelete(null)}>Отмена</button>
            <button class="btn danger-solid" onClick={() => { vm.deleteLog(toDelete); setToDelete(null); setOpen(null); }}>Удалить</button>
          </>
        }>
          <p>Запись исчезнет из истории без возможности восстановления.</p>
        </Window>
      )}
    </Page>
  );
}
