// Weight: record a weigh-in, and the weight window with periods, chart, plan line and the list
// (ui/weight/WeightDialogs.kt, WeightChart.kt).
import { useMemo, useState } from "preact/hooks";
import { analyzeWithAi } from "../../ai/analysis";
import { AiError } from "../../ai/client";
import { TITLE, parseProvider } from "../../ai/providers";
import { localAnalysis } from "../../calc/forecast";
import {
  PERIODS, aheadOfPlanKg, changeLine, dayMonShort, dayMonth, fmt1, planAt, planLine, recalcDue, signedKg, weightView,
  type Point, type WeightPeriod, type WeightView,
} from "../../calc/weight";
import { epochDay, dateOf } from "../../dates";
import type { Profile, ProfileAnalysis } from "../../model";
import {
  addWeight, analysisOf, deleteWeight, getState, profileOf, saveAnalysisQuiet, setPref, useAppState,
} from "../../store";
import { AI_QUICKS } from "../../ai/advisor";
import { AskAiChips } from "../advisor/Advisor";
import { Icons } from "../icons";
import { Window, toast } from "../kit";

const toIso = (day: number) => { const d = dateOf(day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fromIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return epochDay(new Date(y, m - 1, d)); };

/** «Записать вес»: −/+ by 0.1 kg (or type it), today / yesterday / another date. */
export function RecordWeightDialog({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const today = epochDay();
  const p = profileOf(s);
  const sorted = [...s.data.weights].sort((a, b) => b.epochDay - a.epochDay || b.createdAt - a.createdAt);
  const [text, setText] = useState(fmt1(sorted[0]?.kg ?? p?.weightKg ?? 70));
  const [mode, setMode] = useState<"today" | "yesterday" | "other">("today");
  const [other, setOther] = useState(today - 2);
  const [busy, setBusy] = useState(false);
  const day = mode === "today" ? today : mode === "yesterday" ? today - 1 : other;
  const kg = Number(text.replace(",", "."));
  const valid = kg >= 30 && kg <= 300;
  const existing = s.data.weights.find((w) => w.epochDay === day);
  const step = (d: number) => {
    const v = Number.isFinite(kg) && kg > 0 ? kg : 70;
    setText(fmt1(Math.min(300, Math.max(30, Math.round((v + d) * 10) / 10))));
  };
  const save = async () => {
    if (!valid) return;
    setBusy(true);
    await addWeight(kg, day);
    toast("Вес записан");
    onClose();
  };
  const dayWord = mode === "today" ? "сегодня" : mode === "yesterday" ? "вчера" : dayMonth(day);

  return (
    <Window title="Записать вес" onClose={onClose} actions={
      <button class="btn wide" disabled={!valid || busy} onClick={() => void save()}><Icons.Check /> Сохранить</button>
    }>
      <div class="weight-input">
        <button class="round" aria-label="Меньше на 0,1 кг" onClick={() => step(-0.1)}><Icons.Minus /></button>
        <div class="center">
          <input class="big-num" inputMode="decimal" value={text} aria-label="Вес, кг" onInput={(e) => setText((e.target as HTMLInputElement).value.replace(/[^\d.,]/g, ""))} />
          <small>кг</small>
        </div>
        <button class="round" aria-label="Больше на 0,1 кг" onClick={() => step(0.1)}><Icons.Plus /></button>
      </div>
      <p class="muted small center">Нажмите на число, чтобы ввести с клавиатуры</p>
      {!valid && <p class="error-text center">Вес — от 30 до 300 кг</p>}
      <div class="chips-row">
        <button class={`chip${mode === "today" ? " on" : ""}`} onClick={() => setMode("today")}>Сегодня</button>
        <button class={`chip${mode === "yesterday" ? " on" : ""}`} onClick={() => setMode("yesterday")}>Вчера</button>
        <button class={`chip${mode === "other" ? " on" : ""}`} onClick={() => setMode("other")}>Другая</button>
      </div>
      {mode === "other" && (
        <input class="date-input" type="date" value={toIso(other)} max={toIso(today)} aria-label="Дата взвешивания"
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; if (v) setOther(Math.min(today, fromIso(v))); }} />
      )}
      {existing && <p class="small">На {dayWord} уже записано {fmt1(existing.kg)} кг — значение заменится.</p>}
      <p class="muted small">Лучше взвешиваться утром натощак, в одно и то же время.</p>
    </Window>
  );
}

/** «Вес»: periods, chart with the plan line and target, change, goal, recalculation prompt, the list. */
export function WeightDialog({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const today = epochDay();
  const p = profileOf(s)!;
  const a = analysisOf(s);
  const [period, setPeriod] = useState<WeightPeriod>("MONTH");
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState(false);
  const [busy, setBusy] = useState<null | "ai" | "local">(null);
  const points: Point[] = s.data.weights.map((w) => ({ day: w.epochDay, kg: w.kg }));
  const view = useMemo(() => weightView(period, offset, points, today), [period, offset, s.data.weights, today]);
  const sorted = [...s.data.weights].sort((x, y) => y.epochDay - x.epochDay || y.createdAt - x.createdAt);
  const latest = sorted[0] ? { day: sorted[0].epochDay, kg: sorted[0].kg } : null;
  const line = planLine(p, a, points, today);
  const ahead = line && latest ? aheadOfPlanKg(p, line, latest) : null;
  const snooze = Number(s.prefs.recalc_snooze_until ?? 0);
  const due = recalcDue(a, latest, Date.now(), snooze, today);
  const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  const change = changeLine(s.data.weights);

  const recalc = async (withAi: boolean) => {
    setBusy(withAi ? "ai" : "local");
    try {
      const cur = profileOf(getState())!;
      const pace = analysisOf(getState())?.pace ?? null;
      const na: ProfileAnalysis = withAi && provider
        ? await analyzeWithAi({ provider, prefs: getState().prefs }, cur, pace)
        : localAnalysis(cur, pace);
      await saveAnalysisQuiet({ ...na, forWeightKg: cur.weightKg });
      toast("Нормы пересчитаны");
    } catch (e) {
      toast(e instanceof AiError ? e.message : "Не удалось пересчитать нормы");
    }
    setBusy(null);
  };

  return (
    <>
    <Window title="Вес" onClose={onClose} actions={<button class="btn secondary wide" onClick={onClose}>Закрыть</button>}>
      <div class="seg-tabs" role="tablist">
        {PERIODS.map((x) => (
          <button role="tab" aria-selected={period === x.id} class={period === x.id ? "on" : ""} onClick={() => { setPeriod(x.id); setOffset(0); }}>{x.label}</button>
        ))}
      </div>
      <div class="week-head">
        <button class="round small" aria-label="Раньше" disabled={!view.canPrev} onClick={() => setOffset(offset - 1)}><Icons.ChevronLeft /></button>
        <div class="grow center">{view.title}</div>
        <button class="round small" aria-label="Позже" disabled={!view.canNext} onClick={() => setOffset(offset + 1)}><Icons.ChevronRight /></button>
      </div>
      <div class="w-value">
        <b class="big">{view.value != null ? fmt1(view.value) : "—"}</b> {view.value != null && <span class="of">кг</span>}
        <div class="muted small">{view.valueLabel}</div>
      </div>
      <WeightChart view={view} p={p} line={line} />
      {view.change != null && (
        <p class="small">Изменение за период: <b style={{ color: view.change < 0 ? "var(--success)" : view.change > 0 ? "var(--kcal)" : undefined }}>{signedKg(view.change)} кг</b></p>
      )}
      {ahead != null && Math.abs(ahead) >= 0.1 && (
        <p class="small">{ahead > 0 ? `Опережаете план на ${fmt1(ahead)} кг` : `Отстаёте от плана на ${fmt1(-ahead)} кг`}</p>
      )}
      {latest && <p class="small">Сейчас: <b>{fmt1(latest.kg)} кг</b>{change ? ` · ${change}` : ""}</p>}
      {p.targetWeightKg != null && latest && (
        Math.abs(latest.kg - p.targetWeightKg) < 0.05 || (p.goal === "LOSE_WEIGHT" ? latest.kg <= p.targetWeightKg : p.goal === "GAIN_MUSCLE" && latest.kg >= p.targetWeightKg)
          ? <p class="small" style={{ color: "var(--success)" }}><b>Цель {fmt1(p.targetWeightKg)} кг достигнута!</b></p>
          : <p class="small">Цель {fmt1(p.targetWeightKg)} кг — осталось {fmt1(Math.abs(latest.kg - p.targetWeightKg))} кг</p>
      )}

      {due && (
        <section class="card soft">
          <b>Вес изменился — пересчитать нормы?</b>
          <p class="small">С последнего расчёта прошла неделя. {provider ? `${TITLE[provider]} учтёт новый вес.` : "Нормы учтут новый вес."}</p>
          <div class="actions">
            {provider && <button class="btn" disabled={busy != null} onClick={() => void recalc(true)}>{busy === "ai" ? "Считаю…" : "Пересчитать"}</button>}
            <button class="btn secondary" disabled={busy != null} onClick={() => void setPref("recalc_snooze_until", String(Date.now() + 7 * 86_400_000))}>Не сейчас</button>
          </div>
          <button class="btn text" disabled={busy != null} onClick={() => void recalc(false)}>{busy === "local" ? "Считаю…" : "Пересчитать по формулам (бесплатно)"}</button>
        </section>
      )}

      <button class="btn wide" onClick={() => setRecord(true)}><Icons.Plus /> Записать вес</button>
      <AskAiChips quicks={AI_QUICKS.WEIGHT} onAsk={onClose} />

      {sorted.length > 0 && (
        <>
          <h3 class="sub-title">Взвешивания</h3>
          <div class="w-list">
            {sorted.map((w, i) => {
              const prev = sorted[i + 1];
              const diff = prev ? Math.round((w.kg - prev.kg) * 10) / 10 : null;
              return (
                <div class="w-row">
                  <span class="grow">{dayMonth(w.epochDay)}{w.epochDay === today ? " (сегодня)" : ""}</span>
                  {diff != null && diff !== 0 && <small style={{ color: diff < 0 ? "var(--success)" : "var(--kcal)" }}>{signedKg(diff)}</small>}
                  <b>{fmt1(w.kg)} кг</b>
                  <button class="round tiny plain" aria-label={`Удалить взвешивание за ${dayMonth(w.epochDay)}`} onClick={() => void deleteWeight(w.id)}><Icons.Trash /></button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Window>
    {record && <RecordWeightDialog onClose={() => setRecord(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- chart

const W = 320, H = 170, PAD_L = 34, PAD_R = 10, PAD_T = 12, PAD_B = 24;

function WeightChart({ view, p, line }: { view: WeightView; p: Profile; line: ReturnType<typeof planLine> }) {
  const [tap, setTap] = useState<Point | null>(null);
  const pts = view.points;
  if (!pts.length) return <div class="w-chart empty">Нет взвешиваний за этот период</div>;
  const from = view.fromDay, to = view.toDay;
  const planIn = (d: number) => (line ? planAt(line, d) : null);
  const planA = planIn(from), planB = planIn(to);
  const target = p.targetWeightKg ?? null;
  const vals = [...pts.map((x) => x.kg), ...(planA != null ? [planA] : []), ...(planB != null ? [planB] : [])];
  if (target != null && Math.abs(target - pts[pts.length - 1].kg) < 6) vals.push(target);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
  lo -= 0.3; hi += 0.3;
  const x = (d: number) => PAD_L + ((d - from) / Math.max(1, to - from)) * (W - PAD_L - PAD_R);
  const y = (kg: number) => PAD_T + (1 - (kg - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
  const ticks = [lo + 0.3, (lo + hi) / 2, hi - 0.3];
  const path = pts.map((q, i) => `${i ? "L" : "M"}${x(q.day).toFixed(1)} ${y(q.kg).toFixed(1)}`).join("");

  const onTap = (e: MouseEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = pts[0];
    for (const q of pts) if (Math.abs(x(q.day) - px) < Math.abs(x(best.day) - px)) best = q;
    setTap(best);
  };
  const tapPlan = tap ? planIn(tap.day) : null;

  return (
    <div class="w-chart">
      <svg viewBox={`0 0 ${W} ${H}`} onClick={onTap as any} role="img" aria-label={`График веса: ${view.title}`}>
        {ticks.map((t) => (
          <g>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} stroke="var(--separator)" stroke-width="1" />
            <text x={PAD_L - 6} y={y(t) + 4} text-anchor="end" class="ax">{fmt1(t)}</text>
          </g>
        ))}
        {target != null && target > lo && target < hi && (
          <line x1={PAD_L} x2={W - PAD_R} y1={y(target)} y2={y(target)} stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 4" />
        )}
        {planA != null && planB != null && (
          <line x1={x(from)} x2={x(to)} y1={y(planA)} y2={y(planB)} stroke="var(--success)" stroke-width="2" opacity="0.7" />
        )}
        <path d={path} fill="none" stroke="var(--water)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
        {pts.map((q) => <circle cx={x(q.day)} cy={y(q.kg)} r={tap?.day === q.day ? 5.5 : 4} fill="var(--water)" stroke="var(--card)" stroke-width="2" />)}
        {tap && <line x1={x(tap.day)} x2={x(tap.day)} y1={PAD_T} y2={H - PAD_B} stroke="var(--text3)" stroke-width="1" />}
        {view.axis.map((t, i) => (
          <text x={PAD_L + (i / Math.max(1, view.axis.length - 1)) * (W - PAD_L - PAD_R)} y={H - 6} text-anchor={i === 0 ? "start" : i === view.axis.length - 1 ? "end" : "middle"} class="ax">{t}</text>
        ))}
      </svg>
      {tap && (
        <p class="small center">
          {view.monthly ? monthName(tap.day) : dayMonShort(tap.day)}: <b>{fmt1(tap.kg)} кг</b>{tapPlan != null ? ` · план ${fmt1(tapPlan)} кг` : ""}
        </p>
      )}
      <div class="legend">
        <span><i style={{ background: "var(--water)" }} />{view.monthly ? "среднее за месяц" : "вес"}</span>
        {line && <span><i style={{ background: "var(--success)" }} />план по темпу</span>}
        {target != null && target > lo && target < hi && <span><i class="dash" />цель</span>}
      </div>
    </div>
  );
}

const MONTHS_SHORT = ["янв", "февр", "март", "апр", "май", "июнь", "июль", "авг", "сент", "окт", "нояб", "дек"];
const monthName = (day: number) => MONTHS_SHORT[dateOf(day).getMonth()];
