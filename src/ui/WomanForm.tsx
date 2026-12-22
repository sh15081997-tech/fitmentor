// Pregnancy, breastfeeding, after birth: the questions (questionnaire page and the «Профиль» row) and the notes about them.
import { useState } from "preact/hooks";
import { localAnalysis } from "../calc/forecast";
import {
  FULL_TERM, ISSUES, MAX_WEEK, babyAge, extra, fields, goalAllowed, isPregnant, planFor, pregnancyGain, pregnancyWeek, sanitizeWoman, stateLabel,
  trimester, weeksSinceBirth, womanErrors, womanState, LOSS_FROM_WEEK, type WomanFields, type WomanState,
} from "../calc/women";
import { dateOf, epochDay } from "../dates";
import { ruDec } from "../format";
import type { Profile } from "../model";
import { GOALS, labelOf } from "../options";
import { profileOf, saveProfile, useAppState } from "../store";
import { Chips, Errors, Measure, Opt, Q } from "./controls";
import { Icons } from "./icons";
import { Sheet, toast } from "./kit";
import { cleanPlan } from "./Recovery";

const STATES: { id: WomanState; pic: string; label: string; hint: string }[] = [
  { id: "NONE", pic: "🌿", label: "Ничего из этого", hint: "Обычные нормы и тренировки" },
  { id: "PREGNANT", pic: "🤰", label: "Я беременна", hint: "Нормы по сроку, без дефицита и опасных упражнений" },
  { id: "BREASTFEEDING", pic: "🤱", label: "Кормлю грудью", hint: "Больше калорий, белка и воды" },
  { id: "POSTPARTUM", pic: "👶", label: "Недавно родила, не кормлю", hint: "Бережное восстановление" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const toInput = (day: number) => { const d = dateOf(day); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fromInput = (v: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? epochDay(new Date(+m[1], +m[2] - 1, +m[3])) : null;
};

export function DateField({ label, day, max, onChange }: { label: string; day: number | null | undefined; max?: number; onChange: (d: number | null) => void }) {
  return (
    <div class="field">
      <label>{label}
        <input type="date" style={{ marginTop: 6 }} value={day != null ? toInput(day) : ""} max={max != null ? toInput(max) : undefined}
          onInput={(e) => onChange(fromInput((e.target as HTMLInputElement).value))} />
      </label>
    </div>
  );
}

export function WomanForm({ p, update }: { p: Profile; update: (f: (x: Profile) => Profile) => void }) {
  const today = epochDay();
  const f = fields(p);
  const set = (v: WomanFields) => update((x) => ({ ...x, ...v }));
  const pick = (id: WomanState) => set({
    womanState: id,
    ...(id === "PREGNANT" && f.pregnancyStartDay == null ? { pregnancyStartDay: today - 12 * 7 } : {}),
    ...(id === "PREGNANT" && f.prePregnancyKg == null && p.weightKg > 0 ? { prePregnancyKg: p.weightKg } : {}),
    ...(id === "BREASTFEEDING" && f.feeding == null ? { feeding: "FULL" as const } : {}),
  });
  const cur = f.womanState ?? "NONE";
  const born = cur === "BREASTFEEDING" || cur === "POSTPARTUM";
  const e = extra(p, today);
  return (
    <>
      {STATES.map((s) => <Opt pic={s.pic} label={s.label} hint={s.hint} on={cur === s.id} onClick={() => pick(s.id)} />)}
      {cur === "PREGNANT" && (
        <>
          <Measure label="Акушерский срок" value={Math.min(MAX_WEEK, pregnancyWeek(p, today))} min={1} max={MAX_WEEK} step={1} digits={0} unit="нед." accent
            onChange={(v) => set({ pregnancyStartDay: today - v * 7 })} />
          <p class="note">Акушерский срок считают от первого дня последних месячных, его называет врач. Дальше недели идут сами, и нормы меняются вместе со сроком.</p>
          <Measure label="Вес до беременности" value={f.prePregnancyKg ?? (p.weightKg || 65)} min={30} max={250} step={0.1} unit="кг" onChange={(v) => set({ prePregnancyKg: v })} />
        </>
      )}
      {born && (
        <>
          <DateField label="Дата рождения ребёнка" day={f.birthDay} max={today} onChange={(d) => set({ birthDay: d })} />
          {cur === "BREASTFEEDING" && (
            <>
              <Q>Как кормите</Q>
              <Chips items={[{ id: "FULL", label: "Только грудью" }, { id: "MIXED", label: "С прикормом или смесью" }]} isOn={(id) => f.feeding === id}
                onTap={(id) => set({ feeding: id as "FULL" | "MIXED" })} />
            </>
          )}
          <Q hint="Нужно, чтобы беречь живот в тренировках">Как прошли роды</Q>
          <Chips items={[{ id: "N", label: "Естественные" }, { id: "C", label: "Кесарево сечение" }]} isOn={(id) => f.cesarean != null && f.cesarean === (id === "C")}
            onTap={(id) => set({ cesarean: id === "C" })} />
        </>
      )}
      {cur !== "PREGNANT" && (
        <>
          <Q hint="Уберу опасные упражнения и подберу восстановление. Можно пропустить">Если беспокоит после родов</Q>
          <Chips items={ISSUES.filter((i) => i.id !== "scar" || !born || f.cesarean || f.scar)} isOn={(id) => !!f[id]} onTap={(id) => set({ [id]: !f[id] })} />
        </>
      )}
      {e.kcal > 0 && !womanErrors(p, today).length && (
        <div class="panel"><b>К норме добавится {e.kcal} ккал</b><p class="note" style={{ marginTop: 4 }}>и учтутся белок (+{e.proteinG} г к обычной потребности) и вода (+{ruDec(e.waterMl / 1000)} л).</p></div>
      )}
      {cur === "PREGNANT" && trimester(pregnancyWeek(p, today)) === 1 && <div class="panel"><p class="note">В первые три месяца лишние калории ещё не нужны. С 14-й недели ФитМентор добавит их сам.</p></div>}
      {cur !== "NONE" && <p class="note">ФитМентор — помощник, а не врач. Питание и нагрузку сейчас обязательно согласуйте с врачом.</p>}
    </>
  );
}

/** «Профиль» → «Беременность и кормление». */
export function WomanSheet({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const saved = profileOf(s)!;
  const [p, setP] = useState<Profile>(saved);
  const [show, setShow] = useState(false);
  const errors = womanErrors(p);
  const save = async () => {
    if (errors.length) { setShow(true); return; }
    const n = sanitizeWoman(p);
    await saveProfile(n, localAnalysis(n));
    await cleanPlan(n);
    toast(n.goal !== p.goal ? `Нормы пересчитаны. Цель теперь — «${labelOf(GOALS, n.goal)}»` : "Нормы пересчитаны");
    onClose();
  };
  return (
    <Sheet title="Беременность и кормление" sub="Нормы и тренировки подстроятся" onClose={onClose}>
      <WomanForm p={p} update={setP} />
      {!goalAllowed(p, p.goal) && !errors.length && (
        <div class="check warn"><Icons.Info />Цель «{labelOf(GOALS, p.goal)}» сейчас не подходит. После сохранения она сменится на «Здоровье», потом её можно вернуть.</div>
      )}
      {planFor(p) !== "NONE" && planFor(p) !== planFor(saved) && <p class="note">Прежний план тренировок не подойдёт: ФитМентор предложит составить новый.</p>}
      {show && <Errors list={errors} />}
      <button class="btn wide" onClick={save}>Сохранить и пересчитать нормы</button>
    </Sheet>
  );
}

/** The card on «Мои нормы» about what is special now. */
export function WomanNorms({ p }: { p: Profile }) {
  const st = womanState(p);
  if (st === "NONE") return null;
  const e = extra(p);
  const week = pregnancyWeek(p);
  const [lo, hi] = pregnancyGain(p);
  const gained = fields(p).prePregnancyKg != null ? p.weightKg - fields(p).prePregnancyKg! : null;
  return (
    <section class="card soft">
      <h2>{stateLabel(p)}</h2>
      {e.kcal > 0 && <p>Норма уже включает {e.kcal} ккал сверх обычной.</p>}
      {isPregnant(p) && (
        <>
          <p>Обычная прибавка веса за всю беременность при вашем весе до неё — {ruDec(lo)}–{ruDec(hi)} кг{gained != null && gained > 0 ? `. Сейчас +${ruDec(gained)} кг` : ""}. При двойне цифры другие, их скажет врач.</p>
          {week > FULL_TERM && <p>Если малыш уже родился — отметьте это в «Профиль» → «Беременность и кормление».</p>}
        </>
      )}
      {st === "BREASTFEEDING" && <p>Когда начнёте прикорм или закончите кормить, измените это в «Профиле» — норма станет меньше.</p>}
      {!isPregnant(p) && weeksSinceBirth(p) < LOSS_FROM_WEEK && <p>Ребёнку {babyAge(p)}. Сейчас главное — восстановление; цель «Похудеть» откроется через {LOSS_FROM_WEEK} недель после родов.</p>}
    </section>
  );
}
