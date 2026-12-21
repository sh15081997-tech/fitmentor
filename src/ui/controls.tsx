// Questionnaire controls: tiles, option cards, chips, number rows, sliders with a big readout.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Icons } from "./icons";
import { Window } from "./kit";
import "./onboarding.css";

export function Tile({ pic, label, on, onClick, compact }: { pic?: string; label: string; on: boolean; onClick: () => void; compact?: boolean }) {
  return (
    <button class={`tile${on ? " on" : ""}${compact ? " compact" : ""}`} aria-pressed={on} onClick={onClick}>
      {pic && <span class="pic" aria-hidden="true">{pic}</span>}
      {label}
    </button>
  );
}

export function Opt({ pic, level, label, hint, on, onClick, badge }: {
  pic?: string; level?: [number, number]; label: string; hint?: string; on: boolean; onClick: () => void; badge?: string;
}) {
  return (
    <button class={`opt${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>
      {pic && <span class="pic" aria-hidden="true">{pic}</span>}
      {level && <Lvl n={level[0]} of={level[1]} />}
      <span class="t">{label}{hint && <small>{hint}</small>}</span>
      {badge && <span class="badge">{badge}</span>}
    </button>
  );
}

/** Rising bars: how much (activity, stress, fitness) without pictures of people. */
export function Lvl({ n, of }: { n: number; of: number }) {
  return (
    <span class="lvl" aria-hidden="true">
      {Array.from({ length: of }, (_, i) => <i class={i < n ? "on" : ""} style={{ height: `${30 + (70 * (i + 1)) / of}%` }} />)}
    </span>
  );
}

export function Chips<T extends string | number>({ items, isOn, onTap }: { items: { id: T; label: string; emoji?: string }[]; isOn: (id: T) => boolean; onTap: (id: T) => void }) {
  return (
    <div class="chips">
      {items.map((o) => (
        <button class={`chip${isOn(o.id) ? " on" : ""}`} aria-pressed={isOn(o.id)} onClick={() => onTap(o.id)}>
          {o.emoji && <span aria-hidden="true">{o.emoji}</span>}{o.label}
        </button>
      ))}
    </div>
  );
}

export const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function NumRow({ from, to, value, onChange, label }: { from: number; to: number; value: number; onChange: (n: number) => void; label: string }) {
  const ns = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div class="numrow" role="group" aria-label={label}>
      {ns.map((n) => <button class={n === value ? "on" : ""} aria-pressed={n === value} onClick={() => onChange(n)}>{n}</button>)}
    </div>
  );
}

export function Q({ children, hint }: { children: ComponentChildren; hint?: string }) {
  return <div class="q">{children}{hint && <small>{hint}</small>}</div>;
}

export function Errors({ list }: { list: string[] }) {
  if (!list.length) return null;
  return <div class="errors" role="alert">{list.map((e) => <div>{e}</div>)}</div>;
}

export const ru1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
export const kg2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 });

/**
 * Big number + slider. Tap the number to type it; − / + step precisely.
 * [onDone] fires when the finger is lifted (for values that recalculate something heavier).
 */
export function Measure({ label, value, min, max, step, unit, onChange, accent, side, digits = 1, scale }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void;
  accent?: boolean; side?: ComponentChildren; digits?: number; scale?: [string, string];
}) {
  const [typing, setTyping] = useState(false);
  const snap = (v: number) => {
    const s = Math.round(Math.min(max, Math.max(min, v)) / step) * step;
    return Math.round(s * 10 ** digits) / 10 ** digits;
  };
  const pct = ((value - min) / (max - min)) * 100;
  const show = digits === 0 ? String(Math.round(value)) : ru1(value);
  return (
    <div class="panel">
      <div class="cap">{label}</div>
      <div class="row" style={{ alignItems: "flex-end" }}>
        <button class={`readout${accent ? " accent" : ""}`} onClick={() => setTyping(true)} aria-label={`${label}: ${show} ${unit}. Нажмите, чтобы ввести`}>
          <b>{show}</b><span>{unit}</span>
        </button>
        {side}
      </div>
      <div class="measure-row">
        <button class="round" aria-label="Меньше" onClick={() => onChange(snap(value - step))}><Icons.Minus /></button>
        <input type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ "--pct": `${pct}%` }}
          onInput={(e) => onChange(snap(Number((e.target as HTMLInputElement).value)))} />
        <button class="round" aria-label="Больше" onClick={() => onChange(snap(value + step))}><Icons.Plus /></button>
      </div>
      {scale && <div class="scale"><span>{scale[0]}</span><span>{scale[1]}</span></div>}
      {typing && <NumberDialog title={label} unit={unit} value={value} decimal={digits > 0} onClose={() => setTyping(false)} onDone={(v) => onChange(snap(v))} />}
    </div>
  );
}

export function NumberDialog({ title, unit, value, decimal, onClose, onDone }: { title: string; unit: string; value: number | null; decimal?: boolean; onClose: () => void; onDone: (v: number) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value).replace(".", ","));
  const v = Number(text.replace(",", "."));
  const ok = text.trim() !== "" && Number.isFinite(v);
  const done = () => { if (ok) { onDone(v); onClose(); } };
  return (
    <Window title={title} onClose={onClose}
      actions={<><button class="btn" disabled={!ok} onClick={done}>Готово</button><button class="btn text" onClick={onClose}>Отмена</button></>}>
      <div class="field">
        <input autoFocus inputMode={decimal ? "decimal" : "numeric"} value={text} aria-label={`${title}, ${unit}`}
          onInput={(e) => setText((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === "Enter" && done()} />
      </div>
      <p style={{ marginTop: 8 }}>{unit}</p>
    </Window>
  );
}

export function TextArea({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div class="field">
      <label>{label}
        <textarea value={value} placeholder={placeholder} onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)} style={{ marginTop: 6 }} />
      </label>
    </div>
  );
}

/** «—» when unknown, − / + otherwise (push-ups, pull-ups). */
export function Counter({ label, value, onChange, max }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; max: number }) {
  const v = value ?? null;
  return (
    <div class="panel" style={{ padding: 14 }}>
      <div class="cap">{label}</div>
      <div class="row between" style={{ marginTop: 8 }}>
        <button class="round" style={{ width: 44, height: 44 }} aria-label={`${label}: меньше`} onClick={() => onChange(v == null || v <= 0 ? null : v - 1)}><Icons.Minus /></button>
        <b style={{ fontSize: "1.6rem" }} aria-live="polite">{v == null ? "—" : v}</b>
        <button class="round" style={{ width: 44, height: 44 }} aria-label={`${label}: больше`} onClick={() => onChange(Math.min(max, (v ?? 0) + 1))}><Icons.Plus /></button>
      </div>
    </div>
  );
}
