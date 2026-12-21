// Bottom sheet for one food (ui/food/PortionSheet.kt): unit, amount, live kcal and macros;
// calories can be corrected by hand — then the per-100 g value follows.
import { useEffect, useState } from "preact/hooks";
import {
  MEALS, MEAL_LABEL, baseUnit, convert, fmt1, fmtAmount, gramsOf, num, quickAmounts, round1, step, totals, type FoodSpec, type FoodUnit, type Meal, type PortionState,
} from "../../food/library";
import type { ProfileAnalysis } from "../../model";
import { Icons } from "../icons";
import { Chip, MacroStat } from "./parts";

export function PortionSheet({ state, meal, onMeal, favorite, norms, confirmLabel, onFavorite, onDelete, onConfirm, onDismiss }: {
  state: PortionState;
  meal: Meal;
  onMeal: ((m: Meal) => void) | null;
  favorite: boolean | null;
  norms: ProfileAnalysis | null;
  confirmLabel: string;
  onFavorite: () => void;
  onDelete: (() => void) | null;
  onConfirm: (s: FoodSpec, unit: FoodUnit | null, amount: number) => void;
  onDismiss: () => void;
}) {
  const s = state.spec;
  const [unit, setUnit] = useState<FoodUnit | null>(state.unit);
  const [amountText, setAmountText] = useState(fmtAmount(state.amount));
  const [kcalOverride, setKcalOverride] = useState<string | null>(null);
  useEffect(() => { setUnit(state.unit); setAmountText(fmtAmount(state.amount)); setKcalOverride(null); }, [state]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", k);
    document.body.classList.add("sheet-open");
    return () => { window.removeEventListener("keydown", k); document.body.classList.remove("sheet-open"); };
  }, [onDismiss]);

  const amount = num(amountText) ?? 0;
  const grams = gramsOf(unit, amount);
  const manual = kcalOverride != null ? num(kcalOverride) : null;
  const effective: FoodSpec = manual != null && grams > 0 ? { ...s, kcal100: (manual * 100) / grams } : s;
  const t = totals(effective, grams);
  const base = baseUnit(s);
  const st = step(unit, s.liquid);
  const r = (v: number, n: number | undefined) => (n && n > 0 ? v / n : 0);

  return (
    <div class="scrim sheet-scrim" onClick={onDismiss}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
        <div class="grab" />
        <div class="row top">
          <div class="grow">
            <h2>{s.name}</h2>
            <div class="muted small">на 100 {base}: {Math.round(s.kcal100)} ккал · Б {fmt1(s.p100)} · Ж {fmt1(s.f100)} · У {fmt1(s.c100)}</div>
          </div>
          {favorite != null && (
            <button class={`round small${favorite ? " star-on" : ""}`} aria-label={favorite ? "Убрать из избранного" : "В избранное"} aria-pressed={favorite} onClick={onFavorite}>
              <Icons.Star fill={favorite ? "currentColor" : "none"} />
            </button>
          )}
        </div>

        {onMeal && (
          <div class="scroller">{MEALS.map((m) => <Chip label={MEAL_LABEL[m]} on={m === meal} onClick={() => onMeal(m)} />)}</div>
        )}

        <div class="scroller">
          {s.units.map((u) => (
            <Chip label={`${u.name} · ${fmt1(u.grams)} ${base}`} on={unit === u || (unit?.name === u.name && unit?.grams === u.grams)} onClick={() => {
              if (unit?.name !== u.name) { setAmountText(fmtAmount(convert(grams, u))); setUnit(u); }
            }} />
          ))}
          <Chip label={s.liquid ? "миллилитры" : "граммы"} on={unit == null} onClick={() => {
            if (unit != null) {
              const g = round1(grams);
              setAmountText(fmtAmount(g >= 10 ? Math.round(g) : g));
              setUnit(null);
            }
          }} />
        </div>

        <div class="panel">
          <div class="amount-row">
            <button class="round" aria-label="Меньше" onClick={() => setAmountText(fmtAmount(Math.max(unit == null ? 0 : 0.5, amount - st)))}><Icons.Minus /></button>
            <div class="grow center">
              <input
                class="amount"
                inputMode="decimal"
                aria-label="Количество"
                value={amountText}
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value.replace(/[^\d.,]/g, "").slice(0, 6);
                  (e.target as HTMLInputElement).value = v;
                  setAmountText(v);
                }}
              />
              <div class="muted small">{unit ? `${unit.name} · ≈ ${fmt1(grams)} ${base}` : base}</div>
            </div>
            <button class="round" aria-label="Больше" onClick={() => setAmountText(fmtAmount(amount + st))}><Icons.Plus /></button>
          </div>
          <div class="scroller" style={{ marginTop: 10 }}>
            {quickAmounts(unit, s.liquid).map((q) => <Chip label={fmtAmount(q) + (unit == null ? ` ${base}` : "")} on={amount === q} onClick={() => setAmountText(fmtAmount(q))} />)}
          </div>
        </div>

        <div class="panel">
          <div class="kcal-row">
            {kcalOverride == null ? (
              <>
                <div class="big">{t.kcal} <span class="of">ккал</span></div>
                <button class="btn text" onClick={() => setKcalOverride(String(t.kcal))}>Изменить</button>
              </>
            ) : (
              <>
                <input class="kcal-input" inputMode="numeric" aria-label="Калории" value={kcalOverride} autoFocus
                  onInput={(e) => { const v = (e.target as HTMLInputElement).value.replace(/\D/g, "").slice(0, 5); (e.target as HTMLInputElement).value = v; setKcalOverride(v); }} />
                <span class="muted">ккал</span>
              </>
            )}
          </div>
          {kcalOverride != null && <div class="muted small">Своё значение — калорийность на 100 г пересчитается под него.</div>}
          <div class="macros" style={{ marginTop: 12 }}>
            <MacroStat name="Белки" value={`${fmt1(t.protein)} г`} ratio={r(t.protein, norms?.proteinG)} color="var(--protein)" />
            <MacroStat name="Жиры" value={`${fmt1(t.fat)} г`} ratio={r(t.fat, norms?.fatG)} color="var(--fat)" />
            <MacroStat name="Углеводы" value={`${fmt1(t.carbs)} г`} ratio={r(t.carbs, norms?.carbsG)} color="var(--carbs)" />
          </div>
          {norms && <div class="muted small" style={{ marginTop: 6 }}>Полоски — доля дневной нормы</div>}
        </div>

        <div class="row">
          {onDelete && <button class="btn secondary danger" onClick={onDelete}><Icons.Trash /> Удалить</button>}
          <button class="btn grow" disabled={!(amount > 0)} onClick={() => onConfirm(effective, unit, amount)}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
