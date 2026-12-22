// «Упражнения»: women's exercises by zone, with the drawn movement and how to do it. Works without the AI.
import { useState } from "preact/hooks";
import type { PlanExercise } from "../../model";
import { profileOf, useAppState } from "../../store";
import { WOMAN_ZONES } from "../../options";
import { useCatalog } from "../../workouts/catalog";
import { unsuitable } from "../../workouts/safety";
import { WOMEN, type WomanExercise } from "../../workouts/women";
import { zoneName } from "../../workouts/zones";
import { Page, Toggle } from "../food/parts";
import { ExerciseViewer, PlanExerciseVisual } from "./Visuals";
import { useWvm } from "./vm";

const EQUIP: Record<string, string> = { BANDS: "резинка", DUMBBELLS: "гантели", KETTLEBELL: "гиря или гантель", FITBALL: "большой мяч" };

export const toPlan = (w: WomanExercise): PlanExercise => ({
  name: w.ru, sets: w.group === "CARDIO" || w.group === "STRETCH" ? 1 : 3, reps: w.reps, weightKg: 0, restSec: 60, kcal: 20, technique: w.how, notes: "", catalogId: w.id, muscle: w.group,
});

export function LibraryScreen() {
  const s = useAppState();
  const vm = useWvm();
  const cat = useCatalog();
  const p = profileOf(s);
  const [zone, setZone] = useState("GLUTES");
  const [open, setOpen] = useState<WomanExercise | null>(null);
  const special = WOMEN.some((w) => unsuitable(p, toPlan(w), cat));
  const [onlyOk, setOnlyOk] = useState(true);
  const list = WOMEN.filter((w) => w.zone === zone && (!special || !onlyOk || !unsuitable(p, toPlan(w), cat)));
  return (
    <Page title="Упражнения" onBack={() => vm.go({ name: "overview" })}>
      <div class="scroller zone-chips">
        {WOMAN_ZONES.map((z) => <button class={`chip${zone === z.id ? " on" : ""}`} aria-pressed={zone === z.id} onClick={() => setZone(z.id)}>{z.label}</button>)}
      </div>
      {special && <section class="card"><Toggle label="Только подходящие мне сейчас" on={onlyOk} onChange={setOnlyOk} /></section>}
      {zone === "WAIST" && <p class="small lib-note">Эти упражнения укрепляют живот и делают осанку ровнее. Убрать жир только с талии нельзя: он уходит со всего тела, когда вы едите по норме.</p>}
      <section class="card ex-list">
        {list.map((w) => (
          <div class="ex-row">
            <button class="ex-main" onClick={() => setOpen(w)}>
              <PlanExerciseVisual e={toPlan(w)} cat={cat} size={84} />
              <span class="grow"><b>{w.ru}</b><small>{w.reps}{w.equipment ? ` · ${EQUIP[w.equipment[0]] ?? ""}` : " · без инвентаря"}</small></span>
            </button>
          </div>
        ))}
        {!list.length && <p class="small">В зоне «{zoneName(zone)}» сейчас нет подходящих упражнений.</p>}
      </section>
      {open && <ExerciseViewer e={toPlan(open)} cat={cat} onClose={() => setOpen(null)} />}
    </Page>
  );
}
