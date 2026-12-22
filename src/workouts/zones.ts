// Women's zones: finer than the muscle groups. Tags on the workouts come from what the drawn movements light up.
import { MOVES } from "../motion/moves";
import type { Zone } from "../motion/rig";
import type { PlanExercise } from "../model";
import { WOMAN_ZONES } from "../options";
import type { Catalog } from "./catalog";
import { moveFor } from "./safety";
import { womanExercise, type WomanZone } from "./women";

const OF: Record<Zone, WomanZone> = {
  glutes: "GLUTES", abs: "WAIST", thigh: "THIGHS", ham: "THIGHS", calf: "THIGHS", inner: "INNER_THIGHS", biceps: "ARMS", triceps: "ARMS", forearm: "ARMS",
  shoulder: "ARMS", chest: "CHEST", back: "BACK", neck: "BACK", floor: "PELVIC_FLOOR",
};
export const zoneName = (z: string) => WOMAN_ZONES.find((x) => x.id === z)?.label ?? z;

export function zoneOf(e: PlanExercise, cat: Catalog): WomanZone | null {
  const w = womanExercise(e.catalogId);
  if (w) return w.zone;
  const m = moveFor(e, cat);
  return m ? OF[MOVES[m].hi[0]] : null;
}

/** Zones of a workout, most worked first; warm-up walks and stretches don't count. */
export function workoutZones(list: PlanExercise[], cat: Catalog): WomanZone[] {
  const n = new Map<WomanZone, number>();
  for (const e of list) {
    if (e.muscle === "CARDIO" || e.muscle === "STRETCH") continue;
    const z = zoneOf(e, cat);
    if (z && z !== "FULLBODY") n.set(z, (n.get(z) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([z]) => z);
}
