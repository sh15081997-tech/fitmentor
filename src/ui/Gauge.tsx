// Deficit gauge of ui/main/BalanceViews.kt: a half circle from −1200 to +1200 on a 340-wide grid,
// coloured from zero to today's value, the goal mark outside and a glowing knob.
import { projected, type DayBalance, value } from "../calc/balance";
import { int } from "../format";
import { Icons } from "./icons";

export const GAUGE_RANGE = 1200;

const signed = (v: number) => (v < 0 ? "−" : "") + int(Math.abs(v));

function at(t: number, r: number): [number, number] {
  const a = ((180 + 180 * t) * Math.PI) / 180;
  return [170 + r * Math.cos(a), 160 + r * Math.sin(a)];
}

function arc(t0: number, t1: number, r: number): string {
  const [x0, y0] = at(t0, r);
  const [x1, y1] = at(t1, r);
  const sweep = t1 > t0 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export function DeficitGauge({ b, onInfo }: { b: DayBalance; onInfo?: () => void }) {
  const v = value(b);
  const t = Math.min(1, Math.max(0, (v + GAUGE_RANGE) / (2 * GAUGE_RANGE)));
  const goalT = Math.min(1, Math.max(0, (b.goal + GAUGE_RANGE) / (2 * GAUGE_RANGE)));
  const word = b.gain ? "Профицит" : "Дефицит";
  const positive = t >= 0.5;
  const color = positive ? "var(--positive)" : "var(--negative)";
  const [kx, ky] = at(t, 124);
  const [g0x, g0y] = at(goalT, 134);
  const [g1x, g1y] = at(goalT, 144);
  const ga = ((180 + 180 * goalT) * Math.PI) / 180;
  const reach = 149 + 18 * Math.abs(Math.cos(ga)) + 8 * Math.abs(Math.sin(ga));
  const [gx, gy] = at(goalT, reach);

  const ticks = [];
  for (let s = -GAUGE_RANGE; s <= GAUGE_RANGE; s += 100) {
    const tt = (s + GAUGE_RANGE) / (2 * GAUGE_RANGE);
    const major = s % 300 === 0;
    const [x0, y0] = at(tt, major ? 105 : 109);
    const [x1, y1] = at(tt, 113);
    ticks.push(<line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--text2)" stroke-opacity={major ? 0.8 : 0.35} stroke-width={major ? 1.5 : 1} stroke-linecap="round" />);
  }

  return (
    <div class="gauge" role="img" aria-label={`${word} калорий: ${v}, цель ${b.goal}`}>
      <div class="gauge-box">
        <svg viewBox="0 0 340 186" width="100%">
          <defs>
            <linearGradient id="g-fade" gradientUnits="userSpaceOnUse" x1="170" y1="0" x2={Math.abs(kx - 170) < 1 ? 171 : kx} y2="0">
              <stop offset="0" stop-color={color} stop-opacity="0.45" />
              <stop offset="1" stop-color={color} />
            </linearGradient>
            <radialGradient id="g-sun">
              <stop offset="0" stop-color="var(--sun)" stop-opacity="0.85" />
              <stop offset="1" stop-color="var(--sun)" stop-opacity="0" />
            </radialGradient>
          </defs>
          {ticks}
          <path d={arc(0, 1, 124)} stroke="var(--track)" stroke-width="10" fill="none" stroke-linecap="round" />
          {Math.abs(t - 0.5) > 0.002 && <path d={arc(0.5, t, 124)} stroke="url(#g-fade)" stroke-width="10" fill="none" stroke-linecap="round" />}
          <text x={at(0, 124)[0]} y="182" text-anchor="middle" class="gauge-end">−1 200</text>
          <text x={at(1, 124)[0]} y="182" text-anchor="middle" class="gauge-end">+1 200</text>
          <line x1={g0x} y1={g0y} x2={g1x} y2={g1y} stroke="var(--text)" stroke-width="2.5" stroke-linecap="round" />
          <text x={Math.min(322, Math.max(18, gx))} y={Math.max(10, gy + 4)} text-anchor="middle" class="gauge-goal">Цель</text>
          <circle cx={kx} cy={ky} r="28" fill="url(#g-sun)" />
          <circle cx={kx} cy={ky} r="11.5" fill="var(--knob)" stroke={color} stroke-width="3" />
        </svg>
        <div class="gauge-center">
          <button class="gauge-word" onClick={onInfo}>
            {b.isToday ? `${word} сейчас` : `${word} за день`} <Icons.Info />
          </button>
          <div class="gauge-value">{signed(v)}</div>
        </div>
      </div>
      <StatusLine b={b} />
    </div>
  );
}

/** Pregnant or breastfeeding without a weight goal: eating enough is the aim, so no «deficit» is shown. */
export function EnoughGauge({ b, onInfo }: { b: DayBalance; onInfo?: () => void }) {
  const t = b.norm > 0 ? Math.min(1, b.eaten / b.norm) : 0;
  const left = Math.round(b.norm - b.eaten);
  const over = b.eaten > b.norm * 1.15;
  return (
    <div class="gauge" role="img" aria-label={`Съедено ${Math.round(b.eaten)} из ${b.norm} килокалорий`}>
      <div class="gauge-box">
        <svg viewBox="0 0 340 186" width="100%">
          <path d={arc(0, 1, 124)} stroke="var(--track)" stroke-width="16" fill="none" stroke-linecap="round" />
          {t > 0.01 && <path d={arc(0, t, 124)} stroke="var(--accent)" stroke-width="16" fill="none" stroke-linecap="round" />}
        </svg>
        <div class="gauge-center">
          <button class="gauge-word" onClick={onInfo}>Съедено сегодня <Icons.Info /></button>
          <div class="gauge-value">{int(b.eaten)}</div>
        </div>
      </div>
      <div class="gauge-status">{left > 0 ? <>До нормы ещё <b style={{ color: "var(--text)", fontWeight: 650 }}>{int(left)} ккал</b>. Не пропускайте еду</> : over ? "Норма на сегодня с запасом" : "Норма на сегодня набрана"}</div>
    </div>
  );
}

function StatusLine({ b }: { b: DayBalance }) {
  const v = projected(b);
  const color = v >= b.goal ? "var(--success)" : v >= 0 ? "var(--warning)" : "var(--danger)";
  const opposite = b.gain ? "дефицит" : "профицит";
  const strong = (s: string, c = color) => <b style={{ color: c, fontWeight: 650 }}>{s}</b>;
  return (
    <div class="gauge-status">
      {b.isToday ? (
        <>К концу дня {v >= 0 ? strong(`≈ ${int(v)}`) : strong(`${opposite} ${int(-v)}`)}, цель {strong(int(b.goal), "var(--text)")}</>
      ) : (
        <>Цель {strong(int(b.goal), "var(--text)")}, {v >= b.goal ? strong("выполнено") : v >= 0 ? strong(`не хватило ${int(b.goal - v)}`) : strong(`${opposite} ${int(-v)}`)}</>
      )}
    </div>
  );
}
