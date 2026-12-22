// A women's exercise as a plan exercise.
import type { PlanExercise } from "../../model";
import type { WomanExercise } from "../../workouts/women";

export const toPlan = (w: WomanExercise): PlanExercise => ({
  name: w.ru, sets: w.group === "CARDIO" || w.group === "STRETCH" || w.reps === "каждый раз" ? 1 : 3, reps: w.reps, weightKg: 0, restSec: 60, kcal: 20, technique: w.how, notes: "", catalogId: w.id, muscle: w.group,
});
