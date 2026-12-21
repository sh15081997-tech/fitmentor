// Small pieces shared by the food screens.
import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { fmtAmount } from "../../food/library";
import { Icons } from "../icons";

/** Sub-page: back button, large title, optional control on the right. */
export function Page({ title, onBack, trailing, children }: { title: string; onBack?: () => void; trailing?: ComponentChildren; children: ComponentChildren }) {
  useEffect(() => { window.scrollTo({ top: 0 }); }, [title]);
  return (
    <div class="screen food">
      {(onBack || trailing) && (
        <div class="page-top">
          {onBack && <button class="round small" aria-label="Назад" onClick={onBack}><Icons.Back /></button>}
          <div class="grow" />
          {trailing}
        </div>
      )}
      <header class="screen-head"><h1>{title}</h1></header>
      {children}
    </div>
  );
}

/** One food in a list: name, portion text, kcal; tap opens the portion sheet. */
export function FoodLine({ name, sub, kcal, onClick, onAdd }: { name: string; sub: string; kcal: number; onClick: () => void; onAdd?: () => void }) {
  return (
    <div class="food-line">
      <button class="fl-main" onClick={onClick}>
        <span class="fl-t">{name}<small>{sub}</small></span>
        <span class="fl-k">{kcal}<small> ккал</small></span>
      </button>
      {onAdd && <button class="round tiny accent" aria-label={`Добавить: ${name}`} onClick={onAdd}><Icons.Plus /></button>}
    </div>
  );
}

export function Spinner() {
  return <span class="spinner" aria-hidden="true" />;
}

export function Busy({ title, hint }: { title?: string; hint: string }) {
  return (
    <div class="panel busy">
      <Spinner />
      <div>{title && <b>{title}</b>}<div class="muted">{hint}</div></div>
    </div>
  );
}

export function ErrorCard({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div class="errors err-card" role="alert">
      <div>{message}</div>
      {onDismiss && <button class="round tiny" aria-label="Закрыть" onClick={onDismiss}><Icons.Close /></button>}
    </div>
  );
}

/** Small number field («Ккал», «Б», «Граммы»). */
export function NumField({ label, value, onInput, decimal = true }: { label: string; value: string; onInput: (v: string) => void; decimal?: boolean }) {
  return (
    <label class="field nf">
      <span>{label}</span>
      <input
        inputMode={decimal ? "decimal" : "numeric"}
        value={value}
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value.replace(decimal ? /[^\d.,]/g : /\D/g, "").slice(0, 7);
          (e.target as HTMLInputElement).value = v;
          onInput(v);
        }}
      />
    </label>
  );
}

export function TextField({ label, value, onInput, placeholder }: { label: string; value: string; onInput: (v: string) => void; placeholder?: string }) {
  return (
    <label class="field">
      <span class="lbl">{label}</span>
      <input value={value} placeholder={placeholder} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
    </label>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

/** «Белки 24 г» with a bar for the share of the daily norm. */
export function MacroStat({ name, value, ratio, color }: { name: string; value: string; ratio: number; color: string }) {
  return (
    <div class="mstat">
      <div class="name">{name}</div>
      <div class="val">{value}</div>
      <div class="bar"><i style={{ width: `${Math.min(1, Math.max(0, ratio)) * 100}%`, background: color }} /></div>
    </div>
  );
}

export function Chip({ label, on, onClick, icon }: { label: string; on?: boolean; onClick: () => void; icon?: ComponentChildren }) {
  return <button class={`chip${on ? " on" : ""}`} onClick={onClick}>{icon}{label}</button>;
}

export const amountText = fmtAmount;

/** A hidden file input opened by a button: camera («capture») or gallery. */
export function pickFile(capture: boolean, onFile: (f: File) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  if (capture) input.setAttribute("capture", "environment");
  input.style.display = "none";
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) onFile(f);
    input.remove();
  };
  document.body.appendChild(input);
  input.click();
}
