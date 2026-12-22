// «Восстановление после родов»: today's short session by steps, the belly gap check, how to move every day, when to see a doctor.
import { useEffect, useState } from "preact/hooks";
import {
  CHECK_EVERY, SESSIONS_TO_ASK, STEPS, SYMPTOMS, addCheck, answer, birthWeeks, canAsk, checkDue, checkFrom, doneToday, fingersText, lastCheck, lockOf,
  markDone, movesFor, recoveryOf, recoveryActive, recoveryFor, shortMoves, wide, type Recovery, type StepNo, type Symptom,
} from "../calc/recovery";
import { ISSUES, fields, isPregnant, issuesOf, womanState, type Issue } from "../calc/women";
import { dateOf, epochDay, shortDate } from "../dates";
import { plural } from "../format";
import type { Profile } from "../model";
import { MotionFigure } from "../motion/MotionFigure";
import type { MoveId } from "../motion/moves";
import { getState, planOf, profileOf, saveProfileQuiet, savePlan, setPref, useAppState } from "../store";
import { loadCatalog, useCatalog } from "../workouts/catalog";
import { keepScreenOn, setOver, unlockAudio } from "../workouts/feedback";
import { cleanedPlan } from "../workouts/safety";
import { clock, setTarget } from "../workouts/schedule";
import { WOMEN, type WomanExercise } from "../workouts/women";
import { Chips, Q, toggle } from "./controls";
import { Toggle } from "./food/parts";
import { Icons } from "./icons";
import { Sheet, Window, toast } from "./kit";
import { ExerciseViewer, PlanExerciseVisual } from "./workouts/Visuals";
import { toPlan } from "./workouts/toPlan";
import "./cycle.css";
import "./recovery.css";

const KEY = "web_recovery";
const read = () => recoveryOf(getState().prefs[KEY], profileOf(getState()));
const save = (r: Recovery) => setPref(KEY, JSON.stringify(r));
const byMove = (m: MoveId): WomanExercise => WOMEN.find((w) => w.move === m)!;

/** Takes unsuitable exercises out of the plan in use. */
export async function cleanPlan(p: Profile): Promise<boolean> {
  const plan = cleanedPlan(planOf(getState()), p, await loadCatalog());
  if (plan) await savePlan(plan);
  return plan != null;
}
async function setIssue(id: Issue, on: boolean) {
  const p = profileOf(getState());
  if (!p) return;
  const n = { ...p, [id]: on } as Profile;
  await saveProfileQuiet(n);
  if (on && await cleanPlan(n)) toast("Неподходящие упражнения в плане заменены");
}

const times = (reps: string) => (/^\d+$/.test(reps) ? `${reps} ${plural(Number(reps), "раз", "раза", "раз")}` : reps);

const DOCTOR = "Расхождение больше двух пальцев или выпуклость посередине живота через 8 недель после родов. Боль, которая не проходит. " +
  "Подтекает моча, трудно удержать стул или газы. Тяжесть внизу, будто что-то выпадает. Шов покраснел, болит, мокнет или расходится.";
const URGENT = "Сразу за помощью: сильное кровотечение, температура, сильная боль в животе, боль или отёк в одной ноге, боль в груди, одышка.";

// ---------------------------------------------------------------- a session

function Session({ moves, short, onClose, onDone }: { moves: MoveId[]; short?: boolean; onClose: () => void; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const x = byMove(moves[i]);
  const sec = /\d+ по/.test(x.reps) ? 0 : setTarget(x.reps).seconds;
  useEffect(() => { keepScreenOn(true); return () => keepScreenOn(false); }, []);
  useEffect(() => {
    if (end == null) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= end) { setEnd(null); setOver(getState().prefs.workout_sound !== "false"); }
    }, 250);
    return () => clearInterval(t);
  }, [end]);
  const go = (n: number) => { setEnd(null); setI(n); document.querySelector(".rec-session")?.closest(".overlay")?.scrollTo({ top: 0 }); };
  const last = i === moves.length - 1;
  return (
    <Sheet title={x.ru} sub={`${i + 1} из ${moves.length} · ${times(x.reps)}`} onClose={onClose}>
      <div class="rec-session">
        <div class="viewer-motion"><MotionFigure move={x.move} woman animate aspect={1.45} label={`Как выполнять: ${x.ru}`} /></div>
        <section class="card"><p class="rec-how">{x.how}</p></section>
        {sec > 0 && (
          <button class="btn secondary wide" onClick={() => { if (end != null) { setEnd(null); return; } unlockAudio(); setNow(Date.now()); setEnd(Date.now() + sec * 1000); }}>
            {end != null ? `Осталось ${clock(Math.ceil((end - now) / 1000))} · остановить` : `Запустить таймер на ${clock(sec)}`}
          </button>
        )}
        <button class="btn wide" onClick={() => (last ? onDone() : go(i + 1))}>{last ? <><Icons.Check /> {short ? "Готово" : "Закончить занятие"}</> : "Дальше"}</button>
        {i > 0 && <button class="btn secondary wide" onClick={() => go(i - 1)}>Назад</button>}
        <p class="note">Остановитесь, если больно, живот выпирает посередине или появилась тяжесть внизу.</p>
      </div>
    </Sheet>
  );
}

/** A few minutes before an ordinary workout; nothing when recovery isn't current. */
export function RecoveryWarmup() {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const p = profileOf(s);
  const r = recoveryOf(s.prefs[KEY], p);
  if (!p || !recoveryActive(p, r)) return null;
  return (
    <>
      <button class="card soft row-card" onClick={() => setOpen(true)}>
        <span class="badge-ico"><Icons.Heart /></span>
        <span class="grow"><b>Сначала восстановление</b><small>{doneToday(r) ? "Сегодня уже сделано, можно повторить" : "3 упражнения, около 5 минут"}</small></span>
        <Icons.ChevronRight class="chev" />
      </button>
      {open && <Session short moves={shortMoves(p)} onClose={() => setOpen(false)} onDone={() => { void save(markDone(read(), epochDay(), true)); setOpen(false); toast("Готово, теперь тренировка"); }} />}
    </>
  );
}

// ---------------------------------------------------------------- the gap check

function GapSheet({ p, onClose }: { p: Profile; onClose: () => void }) {
  const [fingers, setFingers] = useState<number | null>(null);
  const [bulge, setBulge] = useState<boolean | null>(null);
  const w = birthWeeks(p);
  const early = w != null && w < checkFrom(p);
  const done = async () => {
    const c = { day: epochDay(), fingers: fingers!, bulge: bulge! };
    await save(addCheck(read(), c));
    if (wide(c)) await setIssue("diastasis", true);
    onClose();
  };
  return (
    <Sheet title="Проверка на диастаз" sub="Займёт минуту, лучше до еды" onClose={onClose}>
      {early && <div class="check warn"><Icons.Info />Пока рано: первые {checkFrom(p)} недель расхождение есть почти у всех. Проверьте позже.</div>}
      <div class="viewer-motion"><MotionFigure move="gap_check" woman animate aspect={1.6} label="Лёжа на спине, рука на животе, голова чуть приподнимается" /></div>
      <section class="card">
        <ol class="rec-steps">
          <li>Лягте на спину, согните колени, стопы на полу.</li>
          <li>Положите пальцы поперёк середины живота у пупка, кончиками к полу.</li>
          <li>На выдохе чуть приподнимите голову. Плечи остаются на полу.</li>
          <li>Почувствуйте края мышц по бокам. Сколько пальцев помещается между ними?</li>
          <li>Проверьте так же на 3–4 см выше и ниже пупка. Запишите самое широкое место.</li>
        </ol>
      </section>
      <Q>Сколько пальцев поместилось</Q>
      <Chips items={[1, 2, 3, 4].map((n) => ({ id: n, label: n === 1 ? "1 или меньше" : n === 4 ? "4 и больше" : String(n) }))} isOn={(n) => fingers === n} onTap={setFingers} />
      <Q hint="Валик или «домик», когда поднимаете голову">Живот выпирает посередине?</Q>
      <Chips items={[{ id: "N", label: "Нет" }, { id: "Y", label: "Да" }]} isOn={(id) => bulge != null && bulge === (id === "Y")} onTap={(id) => setBulge(id === "Y")} />
      <button class="btn wide" disabled={early || fingers == null || bulge == null} onClick={done}>Сохранить</button>
      <p class="note">Домашняя проверка примерная. Точно измерит врач или специалист по восстановлению, иногда с помощью УЗИ.</p>
    </Sheet>
  );
}

function GapCard({ p, r, onCheck }: { p: Profile; r: Recovery; onCheck: () => void }) {
  const last = lastCheck(r), prev = r.checks[r.checks.length - 2];
  const marked = issuesOf(p).includes("diastasis");
  const w = birthWeeks(p);
  const early = w != null && w < checkFrom(p);
  return (
    <section class="card">
      <h2>Диастаз</h2>
      {!last && <p>{early ? `Проверить расхождение мышц живота можно будет с ${checkFrom(p)}-й недели после родов. До этого оно есть почти у всех.` : "Это расхождение мышц живота. Проверьте себя: нужны только коврик и пальцы."}</p>}
      {last && (
        <>
          <p><b>{fingersText(last.fingers)}</b>{last.bulge ? ", живот выпирает" : ""} · {shortDate(dateOf(last.day))}{prev && prev.fingers !== last.fingers ? (last.fingers < prev.fingers ? ". Стало уже" : ". Стало шире") : ""}</p>
          {r.checks.length > 1 && (
            <div class="gap-chart" aria-hidden="true">{r.checks.slice(-8).map((c) => <span><i style={{ height: `${c.fingers * 16}px` }} class={wide(c) ? "wide" : ""} /><small>{shortDate(dateOf(c.day)).replace(/^(\d+) (.{3}).*/, "$1 $2")}</small></span>)}</div>
          )}
          <p>{wide(last) ? (w == null || w >= 8 ? "Покажитесь врачу или специалисту по восстановлению. " : "") + "Опасные при диастазе упражнения из плана убраны." : marked ? "Расхождение в пределах обычного. Если врач согласен, отметку можно снять." : "Расхождение в пределах обычного."}</p>
        </>
      )}
      <div class="actions">
        {!early && <button class="btn secondary" onClick={onCheck}>{last ? "Измерить снова" : "Проверить себя"}</button>}
        {marked && last && !wide(last) && <button class="btn secondary" onClick={() => { void setIssue("diastasis", false); toast("Отметка снята"); }}>Снять отметку</button>}
      </div>
      {last && (wide(last) || marked) && <p class="note">Повторяйте раз в {CHECK_EVERY / 7} недели. Упражнения укрепляют живот, но полностью расхождение смыкается не у всех.</p>}
    </section>
  );
}

// ---------------------------------------------------------------- «готовы дальше?»

function AskWindow({ r, onClose }: { r: Recovery; onClose: () => void }) {
  const [list, setList] = useState<Symptom[]>([]);
  const [stay, setStay] = useState(false);
  const ready = async () => {
    const n = answer(read(), list);
    await save(n);
    if (list.length) { setStay(true); return; }
    toast(n.finished ? "Все ступени пройдены" : `Ступень ${n.step}: ${STEPS[n.step - 1].name.toLowerCase()}`);
    onClose();
  };
  if (stay) return (
    <Window title={`Остаёмся на ступени ${r.step}`} onClose={onClose}>
      <p>Это нормально, телу нужно больше времени. Делайте те же упражнения мягче, спрошу снова через {SESSIONS_TO_ASK} занятий.</p>
      <p>Если это не проходит, покажитесь врачу.</p>
    </Window>
  );
  return (
    <Window title="Что-то беспокоит?" onClose={onClose} actions={<><button class="btn secondary" onClick={onClose}>Позже</button><button class="btn" onClick={ready}>{list.length ? "Остаться на этой ступени" : "Нет, всё хорошо"}</button></>}>
      <p>Отметьте, что было во время занятий или после них.</p>
      <div class="rec-asks">{SYMPTOMS.map((x) => <button class={`chip${list.includes(x.id) ? " on" : ""}`} aria-pressed={list.includes(x.id)} onClick={() => setList(toggle(list, x.id))}>{x.label}</button>)}</div>
    </Window>
  );
}

// ---------------------------------------------------------------- the section

export function RecoverySheet({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const cat = useCatalog();
  const p = profileOf(s)!;
  const r = recoveryOf(s.prefs[KEY], p);
  const [run, setRun] = useState(false);
  const [gap, setGap] = useState(false);
  const [ask, setAsk] = useState(false);
  const [open, setOpen] = useState<WomanExercise | null>(null);
  if (run) return <Session moves={movesFor(p, r)} onClose={() => setRun(false)} onDone={() => {
    const n = markDone(read());
    void save(n); setRun(false); toast("Занятие отмечено");
    if (canAsk(p, n)) setAsk(true);
  }} />;
  if (gap) return <GapSheet p={p} onClose={() => setGap(false)} />;

  const moves = movesFor(p, r).map(byMove);
  const step = STEPS[r.step - 1];
  const lock = lockOf(r.step, p, r);
  const next = r.step < 4 ? ((r.step + 1) as StepNo) : null;
  const nextLock = next ? lockOf(next, p, r) : null;
  const known = issuesOf(p);
  const born = ["BREASTFEEDING", "POSTPARTUM"].includes(womanState(p));
  const row = (w: WomanExercise) => (
    <div class="ex-row"><button class="ex-main" onClick={() => setOpen(w)}><PlanExerciseVisual e={toPlan(w)} cat={cat} size={72} /><span class="grow"><b>{w.ru}</b><small>{times(w.reps)}</small></span></button></div>
  );
  return (
    <Sheet title="Восстановление после родов" sub="10–15 минут в день, без инвентаря" onClose={onClose}>
      <section class="card">
        <div class="rec-dots" role="img" aria-label={r.finished ? "Все ступени пройдены" : `Ступень ${r.step} из 4`}>{STEPS.map((x) => <i class={r.finished || x.no < r.step ? "done" : x.no === r.step ? "on" : ""} />)}</div>
        <span class="muted">{r.finished ? "Все ступени пройдены" : `Ступень ${r.step} из 4`}</span>
        <h2>{step.name}</h2>
        <p>{r.finished ? "Можно возвращаться к обычным тренировкам. Эти упражнения остаются с вами, когда захочется." : step.about}</p>
        {r.step === 1 && <p class="small">Можно с первых дней, если врач не запретил. Начните с 2–3 упражнений и коротких прогулок.</p>}
        {lock?.kind === "week" && <div class="check warn"><Icons.Info />Эта ступень подходит с {lock.week}-й недели после родов.</div>}
        {lock?.kind !== "week" && <button class="btn wide" onClick={() => setRun(true)}><Icons.Play /> {doneToday(r) ? "Повторить занятие" : "Начать занятие"}</button>}
        {r.step > 1 && <div class="actions"><button class="btn secondary" onClick={() => void save({ ...r, step: (r.step - 1) as StepNo, onStep: 0, finished: false })}>Вернуться на ступень {r.step - 1}</button></div>}
      </section>

      {!r.finished && (
        <section class="card">
          <h2>{next ? `Дальше: ${STEPS[next - 1].name.toLowerCase()}` : "Закончить восстановление"}</h2>
          {nextLock?.kind === "week" ? <p>Откроется с {nextLock.week}-й недели после родов. Пока укрепляйте основу.</p>
            : nextLock?.kind === "doctor" ? (
              <>
                <p>Сначала нужен осмотр врача{born ? ", обычно через 6–8 недель после родов, после кесарева позже" : ""}. Врач разрешил тренироваться?</p>
                <div class="actions"><button class="btn secondary" onClick={() => void save({ ...r, doctorOk: true })}>Да, разрешил</button></div>
              </>
            ) : canAsk(p, r) ? <><p>Вы хорошо позанимались. Проверим самочувствие.</p><div class="actions"><button class="btn" onClick={() => setAsk(true)}>Перейти дальше</button></div></>
              : <p>Ещё {SESSIONS_TO_ASK - r.onStep} {plural(SESSIONS_TO_ASK - r.onStep, "занятие", "занятия", "занятий")}, и спрошу о самочувствии. Дальше пойдём, только если ничего не беспокоит.</p>}
        </section>
      )}

      <GapCard p={p} r={r} onCheck={() => setGap(true)} />

      <Q hint="Добавлю нужные упражнения и уберу лишние из плана">Что беспокоит</Q>
      <Chips items={ISSUES.filter((i) => i.id !== "scar" || !born || fields(p).cesarean || known.includes("scar"))} isOn={(id) => known.includes(id)} onTap={(id) => void setIssue(id, !known.includes(id))} />

      <h2 class="section-title">Упражнения сегодня</h2>
      <section class="card ex-list">{moves.map(row)}</section>
      <h2 class="section-title">Каждый день</h2>
      <section class="card ex-list">{(["bed_up", "baby_lift"] as MoveId[]).map(byMove).map(row)}</section>

      <section class="card warn-card">
        <h2>Когда нужен врач</h2>
        <p class="body">{DOCTOR}</p>
        <p class="body"><b>{URGENT}</b></p>
      </section>
      <section class="card"><Toggle label="Показывать на главной" on={!r.hidden} onChange={(v) => void save({ ...read(), hidden: !v })} /></section>
      <p class="note">ФитМентор не заменяет врача и не ставит диагнозов.</p>
      {open && <ExerciseViewer e={toPlan(open)} cat={cat} onClose={() => setOpen(null)} />}
      {ask && <AskWindow r={r} onClose={() => setAsk(false)} />}
    </Sheet>
  );
}

/** A row that opens the section: «Тренировки», «Упражнения». Any woman who isn't pregnant can open it. */
export function RecoveryRow({ all }: { all?: boolean }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const p = profileOf(s);
  if (!p || p.sex !== "FEMALE" || isPregnant(p) || (!all && !recoveryFor(p))) return null;
  const r = recoveryOf(s.prefs[KEY], p);
  const sub = !recoveryFor(p) ? "Диастаз, тазовое дно, осанка" : r.finished ? "Все ступени пройдены" : `Ступень ${r.step} из 4 · ${STEPS[r.step - 1].name.toLowerCase()}`;
  return (
    <>
      <button class="card row-card" onClick={() => setOpen(true)}>
        <span class="badge-ico"><Icons.Heart /></span><span class="grow"><b>Восстановление после родов</b><small>{sub}</small></span><Icons.ChevronRight class="chev" />
      </button>
      {open && <RecoverySheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** The card on «Главная». */
export function RecoveryCard() {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const p = profileOf(s);
  const r = recoveryOf(s.prefs[KEY], p);
  if (!p || r.hidden || !recoveryActive(p, r)) return null;
  const today = epochDay();
  const week = r.done.filter((d) => today - d < 7).length;
  const due = checkDue(p, r, today);
  return (
    <>
      <section class="card cycle-card">
        <button class="cyc-main" onClick={() => setOpen(true)}>
          <span class="label" style={{ color: "var(--accent)" }}><Icons.Heart /> <span class="muted">Восстановление</span></span>
          <b>{r.finished ? "Все ступени пройдены" : `Ступень ${r.step}: ${STEPS[r.step - 1].name.toLowerCase()}`}</b>
          <small>{doneToday(r, today) ? "Сделано сегодня" : "Сегодня ещё не занимались"} · за неделю {week} {plural(week, "занятие", "занятия", "занятий")}</small>
          {due && <small>Пора измерить расхождение живота</small>}
        </button>
        {!doneToday(r, today) && !r.finished && (
          <div class="actions">
            <button class="btn" onClick={() => setOpen(true)}>Открыть</button>
            <button class="btn secondary" onClick={() => { void save(markDone(read())); toast("Отмечено"); }}>Уже сделала</button>
          </div>
        )}
      </section>
      {open && <RecoverySheet onClose={() => setOpen(false)} />}
    </>
  );
}
