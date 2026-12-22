// Made-up data for screenshots and checks (only in the development build, via ?demo).
import { makeBackup } from "./backup";
import { dateOf, epochDay } from "./dates";
import { DEFAULT_PROFILE, type PlanExercise, type PlanWorkout, type Profile, type WorkoutLogRow, type WorkoutPlan } from "./model";
import { getState, importBackup, snoozeBackup, unlockAchievements } from "./store";
import { dayOf, formatWeight, mondayOf, weekOf, weekday } from "./workouts/schedule";

/** [withWorkouts] = false gives the file the Android test WebBackupTest expects (no plan, no workouts). */
export function demoBackup(now = new Date(), prefs: Record<string, string> = {}, withWorkouts = true): string {
  const today = epochDay(now);
  const t = now.getTime();
  const profile: Profile = {
    ...DEFAULT_PROFILE, name: "Алекс", sex: "MALE", age: 29, heightCm: 182, weightKg: 86, activity: "MODERATE",
    trainingDaysPerWeek: 3, sessionMinutes: 55, goal: "LOSE_WEIGHT", targetWeightKg: 78, goalWeeks: 16,
    goalStartEpochDay: today - 25, habitsAnswered: true, updatedAt: t - 86_400_000 * 25,
  };
  const analysis = {
    summary: "Демо", bmi: 26, dailyCalories: 2140, proteinG: 151, fatG: 67, carbsG: 233, waterMl: 3000,
    weeklyWeightChangeKg: -0.63, recommendations: [], warnings: [], byAi: true, createdAt: t, paces: [], pace: "MEDIUM",
    termVerdict: "REALISTIC", termComment: "", realisticWeeks: 14, manual: false, forWeightKg: 86,
  };
  const food = [
    { name: "Овсянка с бананом", kcal: 412, protein: 14, fat: 8, carbs: 70, meal: "BREAKFAST", hour: 8 },
    { name: "Куриная грудка с рисом", kcal: 615, protein: 67, fat: 15, carbs: 48, meal: "LUNCH", hour: 13 },
  ].map((f, i) => ({
    id: i + 1, epochDay: today, createdAt: t - (12 - f.hour) * 3_600_000, meal: f.meal, name: f.name, grams: 300, kcal: f.kcal,
    protein: f.protein, fat: f.fat, carbs: f.carbs, source: "AI", kcal100: null, p100: null, f100: null, c100: null,
    unit: null, unitGrams: null, amount: null, foodRef: null,
  }));
  const water = [0, 1, 2, 3, 4].map((i) => ({ id: i + 1, epochDay: today, createdAt: t - (5 - i) * 3_600_000, ml: 250 }));
  const weights = [86.4, 86.0, 85.6, 85.1, 84.6, 84.3].map((kg, i) => ({ id: i + 1, epochDay: today - 25 + i * 5, createdAt: t - (25 - i * 5) * 86_400_000, kg }));
  const plan = demoPlan(today, profile.updatedAt);
  const workoutLogs = withWorkouts ? demoLogs(plan, today) : [];
  const plans = withWorkouts ? [{ id: 1, json: JSON.stringify(plan) }] : [];
  // A month of history for «Прогресс» (not in the Android test file).
  const healthDays: { epochDay: number; steps: number | null; distanceKm: null; activeKcal: null; sleepMinutes: null; restingHr: null; hrAvg: null; updatedAt: number }[] = [];
  if (withWorkouts) {
    const wave = (d: number, k: number) => (Math.sin(d * k) + 1) / 2;
    for (let d = today - 27; d < today; d++) {
      if ((d * 7) % 11 === 0) continue; // a few days without the diary
      const day = 1850 + Math.round(wave(d, 1.7) * 450);
      const parts: [string, number, string, number][] = [["Омлет с овощами", 0.27, "BREAKFAST", 8], ["Курица с гречкой", 0.4, "LUNCH", 13], ["Творог с ягодами", 0.13, "SNACK", 16], ["Рыба с салатом", 0.2, "DINNER", 19]];
      for (const [name, k, meal, hour] of parts) {
        const kcal = Math.round(day * k);
        food.push({
          id: food.length + 1, epochDay: d, createdAt: dateOf(d).getTime() + hour * 3_600_000, meal, name, grams: 250, kcal,
          protein: Math.round((kcal * 0.3) / 4), fat: Math.round((kcal * 0.28) / 9), carbs: Math.round((kcal * 0.42) / 4), source: "AI",
          kcal100: null, p100: null, f100: null, c100: null, unit: null, unitGrams: null, amount: null, foodRef: null,
        });
      }
      const glasses = 7 + Math.round(wave(d, 2.3) * 6);
      for (let g = 0; g < glasses; g++) water.push({ id: water.length + 1, epochDay: d, createdAt: dateOf(d).getTime() + (9 + g) * 3_600_000, ml: 250 });
    }
    for (let d = today - 20; d <= today; d++) {
      healthDays.push({ epochDay: d, steps: d === today ? 4870 : 5200 + Math.round(wave(d, 1.3) * 7600), distanceKm: null, activeKcal: null, sleepMinutes: null, restingHr: null, hrAvg: null, updatedAt: t });
    }
  }
  return makeBackup(
    {
      profiles: [{ id: 1, json: JSON.stringify(profile), analysisJson: JSON.stringify(analysis) }],
      plans, workoutLogs, food, myFoods: [], water, weights, reviews: [], healthDays, achievements: [], advisorFavorites: [],
    },
    prefs,
    t,
  );
}

type Ex = [name: string, sets: number, reps: string, kg: number, rest: number, catalogId: number, muscle: string];
const ex = ([name, sets, reps, weightKg, restSec, catalogId, muscle]: Ex): PlanExercise => ({
  name, sets, reps, weightKg, restSec, kcal: 25, catalogId, muscle,
  technique: "Спина прямая, движение плавное, без рывков. Типичная ошибка — слишком большой вес и неполная амплитуда.",
  notes: "При дискомфорте уменьшите вес.",
});

/** A plan with today as a workout day, started three weeks ago. */
function demoPlan(today: number, profileUpdatedAt: number): WorkoutPlan {
  const d0 = weekday(today);
  const days = [d0, ((d0 + 1) % 7) + 1, ((d0 + 3) % 7) + 1].sort((a, b) => a - b);
  const w = (dayOfWeek: number, title: string, list: Ex[]): PlanWorkout => ({
    dayOfWeek, title, location: "Дома", durationMin: 55, kcal: 320,
    warmup: "5 минут: марш на месте, круги руками, наклоны, подъёмы на носки.",
    cooldown: "5 минут: растяжка ног, спины и плеч, спокойное дыхание.",
    exercises: list.map(ex),
  });
  const workouts = (k: number): PlanWorkout[] => [
    w(days[0], "Верх тела", [
      ["Жим гантелей лёжа", 3, "10", 12 + k * 2, 90, 207, "CHEST"],
      ["Тяга в наклоне на блоке сидя", 3, "12", 30 + k * 5, 90, 586, "BACK"],
      ["Жим гантели одной рукой стоя", 3, "10", 8 + k, 60, 220, "SHOULDERS"],
      ["Сгибание рук с гантелями", 3, "12", 8, 60, 209, "ARMS"],
      ["Обратные отжимания от скамьи", 3, "до отказа", 0, 60, 65, "ARMS"],
    ]),
    w(days[1], "Ноги и пресс", [
      ["Приседания с гантелями", 4, "12", 14 + k * 2, 90, 232, "LEGS"],
      ["Выпады с гантелями", 3, "на каждую ногу 10", 10, 90, 215, "LEGS"],
      ["Жим ногами", 3, "12", 80, 90, 386, "LEGS"],
      ["Ягодичный мостик", 3, "15", 0, 45, 81, "LEGS"],
      ["Скручивания", 3, "20", 0, 45, 176, "ABS"],
    ]),
    w(days[2], "Всё тело", [
      ["Приседания с гантелями", 3, "10", 16, 90, 232, "LEGS"],
      ["Жим гантелей лёжа", 3, "8–10", 14, 90, 207, "CHEST"],
      ["Тяга гантелей к подбородку", 3, "12", 8, 60, 712, "SHOULDERS"],
      ["Подъём гантели перед собой", 3, "12", 6, 60, 271, "SHOULDERS"],
      ["Супермен", 3, "30 сек", 0, 45, 753, "BACK"],
    ]),
  ];
  return {
    title: "Похудение и тонус: 16 недель",
    overview: "Программа рассчитана на постепенное снижение веса с сохранением мышц. Первая фаза — освоение техники, вторая — рост нагрузки, третья — закрепление. Три тренировки в неделю: верх тела, ноги и пресс, всё тело.",
    generalTips: ["Спите не меньше 7 часов.", "Пейте воду в течение тренировки.", "Записывайте рабочие веса — так проще прогрессировать."],
    phases: [
      { name: "Освоение техники", weekStart: 1, weekEnd: 4, focus: "Учимся правильно выполнять базовые движения.", progression: "Каждую неделю +1 повтор; когда делаете верх диапазона во всех подходах — +1 кг.", effort: "6", workouts: workouts(0) },
      { name: "Рост нагрузки", weekStart: 5, weekEnd: 10, focus: "Постепенно увеличиваем веса и объём.", progression: "+2,5 кг, когда все подходы даются легко. Неделя 8 — разгрузочная.", effort: "7–8", workouts: workouts(1) },
      { name: "Закрепление", weekStart: 11, weekEnd: 16, focus: "Держим достигнутое и добавляем интенсивность.", progression: "Сокращаем отдых на 15 секунд каждые две недели.", effort: "8–9", workouts: workouts(2) },
    ],
    startEpochDay: mondayOf(today) - 21, trainingDays: days, createdAt: Date.now() - 21 * 86_400_000, profileUpdatedAt, dayOverrides: {},
  };
}

/** Done workouts on the planned days of the last three weeks, one missed in the first week. */
function demoLogs(plan: WorkoutPlan, today: number): WorkoutLogRow[] {
  const logs: WorkoutLogRow[] = [];
  let skipped = false;
  for (let d = plan.startEpochDay!; d < today; d++) {
    const ref = dayOf(plan, d).workouts[0];
    if (!ref) continue;
    if (!skipped) { skipped = true; continue; }
    const start = dateOf(d).getTime() + 18 * 3_600_000;
    const result = {
      phaseIndex: ref.phaseIndex, workoutIndex: ref.workoutIndex, rating: 3, comment: "",
      exercises: ref.workout.exercises.map((e) => ({ name: e.name, sets: Array.from({ length: e.sets }, () => ({ reps: e.reps, weightKg: formatWeight(e.weightKg), done: true })) })),
    };
    const sets = result.exercises.reduce((n, e) => n + e.sets.length, 0);
    logs.push({
      id: logs.length + 1, epochDay: d, startedAt: start, finishedAt: start + 52 * 60_000, title: ref.workout.title, phaseName: plan.phases[ref.phaseIndex].name,
      week: weekOf(plan, d), kcal: ref.workout.kcal, setsDone: sets, setsTotal: sets, json: JSON.stringify(result),
    });
  }
  return logs;
}

export async function loadDemo() {
  const params0 = new URLSearchParams(location.search);
  const theme = params0.has("dark") ? "DARK" : "LIGHT";
  await importBackup(demoBackup(new Date(), { appearance: JSON.stringify({ theme, accent: "GREEN", textSize: "NORMAL", simpleGraphics: false }) }));
  const params = new URLSearchParams(location.search);
  // Earned achievements count as already shown, unless ?demo&achv asks for the «Новое достижение!» window.
  const { achievementStats, unlockedIds } = await import("./calc/progress");
  const { progressInput } = await import("./ui/progress/input");
  await unlockAchievements(unlockedIds(achievementStats(progressInput(getState()))), !params.has("achv"));
  // ?demo&woman=none|pregnant|feeding: a woman's profile; the plan is for her unless &oldplan.
  const w = params.get("woman");
  if (w) await demoWoman(w, params.has("oldplan"));
  // ?demo&nudge shows the weekly backup reminder.
  if (params.has("nudge")) {
    const { setKv } = await import("./db");
    await setKv("lastBackupAt", 0);
    location.replace(location.pathname + "?demo-done" + location.hash);
  } else {
    await snoozeBackup(7);
  }
}

async function demoWoman(kind: string, oldPlan: boolean) {
  const { localAnalysis } = await import("./calc/forecast");
  const { planFor } = await import("./calc/women");
  const { WOMEN } = await import("./workouts/women");
  const { toPlan } = await import("./ui/workouts/toPlan");
  const { profileOf, planOf, saveProfileQuiet, saveAnalysisQuiet, savePlan, setPref } = await import("./store");
  const today = epochDay();
  const s = getState();
  const p: Profile = {
    ...profileOf(s)!, name: "Мария", sex: "FEMALE", heightCm: 167, weightKg: 68, targetWeightKg: null, goal: "HEALTH", focusMuscles: ["GLUTES", "WAIST"],
    ...(kind === "pregnant" ? { womanState: "PREGNANT", pregnancyStartDay: today - 22 * 7, prePregnancyKg: 62 } : {}),
    ...(kind === "feeding" ? { womanState: "BREASTFEEDING", birthDay: today - 70, feeding: "FULL", cesarean: false } : {}),
    ...(kind === "none" ? { goal: "LOSE_WEIGHT", targetWeightKg: 62 } : {}),
  };
  await saveProfileQuiet(p);
  await saveAnalysisQuiet(localAnalysis(p));
  if (kind !== "pregnant") await setPref("web_cycle", JSON.stringify({ days: [0, 1, 2, 3, 28, 29, 30, 31, 32, 56, 57].map((d) => today - 57 + d) }));
  // ?demo&woman=feeding&gap: a gap found, the second step
  if (new URLSearchParams(location.search).has("gap")) {
    await saveProfileQuiet({ ...p, diastasis: true, leak: true } as Profile);
    await setPref("web_recovery", JSON.stringify({ step: 2, onStep: 6, doctorOk: true, birth: today - 70, done: [1, 2, 3, 5, 6, 8, 9].map((d) => today - d),
      checks: [{ day: today - 29, fingers: 4, bulge: true }, { day: today - 15, fingers: 3, bulge: true }] }));
  }
  if (oldPlan) return;
  const pick = (moves: string) => moves.split(" ").map((m) => toPlan(WOMEN.find((x) => x.move === m)!));
  const plan = planOf(getState())!;
  const days = ["squat_chair clam donkey kick_back birddog cat", "pushup_wall row_band chest_back plank_side_knee breathe_sit", "lunge_back hydrant seat_ball calf kegel_sit butterfly"];
  const titles = ["Ягодицы и бёдра", "Руки, спина и осанка", "Ноги и тазовое дно"];
  await savePlan({ ...plan, title: "Сила и самочувствие", madeFor: planFor(p), doctorOk: true,
    phases: plan.phases.map((f) => ({ ...f, workouts: f.workouts.map((w, i) => ({ ...w, title: titles[i], exercises: pick(days[i]) })) })) });
}
