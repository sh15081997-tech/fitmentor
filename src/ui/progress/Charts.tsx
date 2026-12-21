// Charts of «Прогресс» (ui/charts/Charts.kt BarChart, LineChart, MonthCalendar; ui/progress/WeekBalanceCard.kt WeekBars).
// Tap a bar or a point to read its value.
import { useState } from "preact/hooks";
import type { SeriesPoint } from "../../calc/progress";
import { dateOf, epochDay } from "../../dates";
import { int } from "../../format";
import { Icons } from "../icons";

const W = 340;

function Readout({ text, hint }: { text: string | null; hint: string }) {
  return <div class="chart-readout">{text ? <span class="readout-pill">{text}</span> : <span class="muted small">{hint}</span>}</div>;
}

function Axis({ labels }: { labels: string[] }) {
  return <div class="axis">{labels.map((l) => <span>{l}</span>)}</div>;
}

const axisOf = (days: number[], labelOf: (d: number) => string) =>
  days.length <= 2 ? days.map(labelOf) : [labelOf(days[0]), labelOf(days[Math.floor(days.length / 2)]), labelOf(days[days.length - 1])];

const tapIndex = (e: MouseEvent, n: number) => {
  const r = (e.currentTarget as SVGElement).getBoundingClientRect();
  return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n)));
};

/** Single-series bars with an optional dashed reference line (norm / goal). */
export function BarChart({ points, color, format, labelOf, refValue, refLabel, height = 170, description }: {
  points: SeriesPoint[]; color: string; format: (v: number) => string; labelOf: (d: number) => string;
  refValue?: number | null; refLabel?: string; height?: number; description: string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  if (!points.some((p) => p.value != null)) return <p class="muted small">Нет данных за этот период</p>;
  const H = height;
  const maxV = Math.max(...points.map((p) => p.value ?? 0), refValue ?? 0) || 1;
  const top = maxV * 1.12;
  const n = points.length;
  const gap = n > 40 ? 1 : 2;
  const cell = (W + gap) / n;
  const barW = Math.min(22, Math.max(1, cell - gap));
  const r = Math.min(barW / 2, 4);
  const p = sel != null ? points[sel] : null;
  const shown = p ? `${labelOf(p.startDay)}: ${p.value != null ? format(p.value) : "нет данных"}` : null;
  return (
    <div class="chart">
      <Readout text={shown} hint={refLabel && refValue ? `Пунктир — ${refLabel}: ${format(refValue)}` : "Нажмите на столбик, чтобы увидеть значение"} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description} onClick={(e) => setSel(tapIndex(e as any, n))}>
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--separator)" />
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--separator)" opacity="0.6" />
        {points.map((q, i) => {
          if (q.value == null) return null;
          const h = Math.max(1, (q.value / top) * H);
          const x = i * cell + (cell - gap - barW) / 2;
          const y = H - h;
          const rr = Math.min(r, h);
          const d = `M${x} ${H}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + barW - rr}Q${x + barW} ${y} ${x + barW} ${y + rr}V${H}Z`;
          return <path class="bar-grow" d={d} fill={color} opacity={sel == null || sel === i ? 1 : 0.4} />;
        })}
        {refValue != null && refValue > 0 && (
          <line x1="0" x2={W} y1={H - (refValue / top) * H} y2={H - (refValue / top) * H} stroke="var(--text2)" stroke-width="1.5" stroke-dasharray="8 6" />
        )}
      </svg>
      <Axis labels={axisOf(points.map((q) => q.startDay), labelOf)} />
    </div>
  );
}

/** Points over days, with an optional dashed reference line (e.g. the target weight). */
export function LineChart({ points, fromDay, toDay, color, format, labelOf, refValue, refLabel, height = 180, description }: {
  points: [number, number][]; fromDay: number; toDay: number; color: string; format: (v: number) => string;
  labelOf: (d: number) => string; refValue?: number | null; refLabel?: string; height?: number; description: string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  if (!points.length) return <p class="muted small">Нет данных за этот период</p>;
  const H = height;
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const values = [...sorted.map((p) => p[1]), ...(refValue != null ? [refValue] : [])];
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.15, 0.5);
  const yMin = lo - pad, yMax = hi + pad;
  const span = Math.max(1, toDay - fromDay);
  const inset = 6;
  const px = (d: number) => inset + ((d - fromDay) / span) * (W - 2 * inset);
  const py = (v: number) => H - inset - ((v - yMin) / (yMax - yMin)) * (H - 2 * inset);
  const pts = sorted.map(([d, v]) => [px(d), py(v)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const area = pts.length >= 2 ? `${line}L${pts[pts.length - 1][0]} ${H}L${pts[0][0]} ${H}Z` : "";
  const gid = `g${description.length}${Math.round(lo * 10)}`;
  const onTap = (e: MouseEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const day = fromDay + ((e.clientX - r.left) / r.width) * span;
    let best = 0;
    sorted.forEach((p, i) => { if (Math.abs(p[0] - day) < Math.abs(sorted[best][0] - day)) best = i; });
    setSel(best);
  };
  const s = sel != null ? sorted[sel] : null;
  return (
    <div class="chart">
      <Readout text={s ? `${labelOf(s[0])}: ${format(s[1])}` : null} hint={refLabel && refValue != null ? `Пунктир — ${refLabel}: ${format(refValue)}` : "Нажмите на точку, чтобы увидеть значение"} />
      <div class="line-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description} onClick={onTap as any}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color={color} stop-opacity="0.2" />
              <stop offset="1" stop-color={color} stop-opacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--separator)" />
          <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--separator)" opacity="0.6" />
          {refValue != null && <line x1="0" x2={W} y1={py(refValue)} y2={py(refValue)} stroke="var(--text2)" stroke-width="1.5" stroke-dasharray="8 6" />}
          {sel != null && <line x1={pts[sel][0]} x2={pts[sel][0]} y1="0" y2={H} stroke="var(--text2)" opacity="0.5" />}
          {area && <path d={area} fill={`url(#${gid})`} />}
          {pts.length >= 2 && <path class="line-draw" pathLength={1} d={line} fill="none" stroke={color} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />}
          {(sorted.length <= 45 ? pts.map((p, i) => [p, i] as const) : sel != null ? [[pts[sel], sel] as const] : []).map(([[x, y], i]) => (
            <circle cx={x} cy={y} r={sel === i ? 6 : 4} fill={color} stroke="var(--card)" stroke-width="2" />
          ))}
        </svg>
        <span class="y-top">{format(yMax - pad)}</span>
        <span class="y-bottom">{format(yMin + pad)}</span>
      </div>
      <Axis labels={[labelOf(fromDay), labelOf(fromDay + Math.floor(span / 2)), labelOf(toDay)]} />
    </div>
  );
}

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

/** Month grid: done days filled, planned days outlined, missed ones grey, today highlighted. */
export function MonthCalendar({ year, month, done, planned, today, onPrev, onNext }: {
  year: number; month: number; done: Set<number>; planned: Set<number>; today: number; onPrev: () => void; onNext: () => void;
}) {
  const first = epochDay(new Date(year, month, 1));
  const length = new Date(year, month + 1, 0).getDate();
  const offset = (dateOf(first).getDay() + 6) % 7;
  const t = dateOf(today);
  const canNext = year < t.getFullYear() || (year === t.getFullYear() && month < t.getMonth());
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length }, (_, i) => first + i)];
  return (
    <div class="month-cal">
      <div class="week-head">
        <button class="round small" aria-label="Предыдущий месяц" onClick={onPrev}><Icons.ChevronLeft /></button>
        <div class="grow center"><b>{MONTHS[month]} {year}</b></div>
        <button class="round small" aria-label="Следующий месяц" disabled={!canNext} onClick={onNext}><Icons.ChevronRight /></button>
      </div>
      <div class="cal-grid">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => <span class="dow">{d}</span>)}
        {cells.map((d) => {
          if (d == null) return <span />;
          const isDone = done.has(d), isPlanned = planned.has(d);
          const cls = isDone ? "done" : isPlanned ? (d < today ? "missed" : "planned") : d === today ? "today" : "";
          return (
            <span class={`cal-day ${cls}${d > today ? " future" : ""}${d === today ? " is-today" : ""}`}>
              {isDone ? <Icons.Check aria-label="Тренировка выполнена" /> : dateOf(d).getDate()}
            </span>
          );
        })}
      </div>
      <div class="legend">
        <span><i style={{ background: "var(--accent)" }} />выполнено</span>
        <span><i class="ring" />запланировано</span>
        <span><i class="ring grey" />пропущено</span>
      </div>
    </div>
  );
}

const WEEKDAY = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
const kcalText = (v: number) => (v < 0 ? "−" : "") + int(Math.abs(v));
const roundTo100 = (v: number) => Math.round(v / 100) * 100;

/** Seven pill bars (Mon..Sun), dashed grid, a solid reference line labelled on the right, negatives below zero. */
export function WeekBars({ values, color, refValue: ref, refLabel, description }: { values: (number | null)[]; color: string; refValue: number | null; refLabel: string; description: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const H = 150, LABEL = 44, plotW = W - LABEL;
  const present = values.filter((v): v is number => v != null);
  const top = Math.max(100, Math.max(0, ...present), ref ?? 0) * 1.15;
  const bottom = Math.min(0, ...present) * 1.15;
  const y = (v: number) => H - ((v - bottom) / (top - bottom)) * H;
  const zeroY = y(0);
  const refY = ref != null && ref > 0 ? y(ref) : null;
  const slot = plotW / 7, barW = slot * 0.42;
  const onTap = (e: MouseEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    if (x <= plotW) setSel(Math.min(6, Math.max(0, Math.floor((x / plotW) * 7))));
  };
  return (
    <div class="chart">
      <Readout text={sel != null ? `${WEEKDAY[sel]}: ${values[sel] != null ? kcalText(values[sel]!) + " ккал" : "нет данных"}` : null} hint="Нажмите на столбик, чтобы увидеть значение" />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description} onClick={onTap as any}>
        {[top / 1.15 / 3, (top / 1.15) * 2 / 3, top / 1.15].map((v) => {
          const yy = y(v);
          if (refY != null && Math.abs(yy - refY) < 16) return null;
          return (
            <g>
              <line x1="0" x2={plotW} y1={yy} y2={yy} stroke="var(--separator)" stroke-dasharray="5 5" />
              <text x={W} y={yy - 2} text-anchor="end" class="ax">{int(roundTo100(v))}</text>
            </g>
          );
        })}
        <line x1="0" x2={plotW} y1={zeroY} y2={zeroY} stroke="var(--separator)" />
        {values.map((v, i) => {
          if (v == null) return null;
          const x = i * slot + (slot - barW) / 2;
          const yv = y(v);
          const topY = Math.min(yv, zeroY);
          const h = Math.max(2, Math.abs(yv - zeroY));
          const base = v < 0 ? "var(--danger)" : color;
          return (
            <rect class="bar-grow" x={x} y={topY} width={barW} height={h} rx={barW / 2} fill={base}
              fill-opacity={sel == null || sel === i ? 0.35 : 0.15} stroke={sel === i ? base : "none"} stroke-width="1.5" />
          );
        })}
        {refY != null && (
          <g>
            <line x1="0" x2={plotW} y1={refY} y2={refY} stroke={color} stroke-width="2" />
            <text x={W} y={refY + 4} text-anchor="end" class="ax strong" fill={color}>{int(ref!)}</text>
          </g>
        )}
      </svg>
      <div class="axis week" style={{ paddingRight: `${(LABEL / W) * 100}%` }}>{WEEKDAY.map((d) => <span>{d}</span>)}</div>
      <div class="ref-note" style={{ color }}>линия — {refLabel}</div>
    </div>
  );
}
