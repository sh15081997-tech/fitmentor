// Workouts and weight: the same checks as the Android tests PlanScheduleTest, WorkoutStepsTest, StreakTest,
// PlanEditTest and WeightRepoTest.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { PLAN_SCHEMA, parsePlan } from "../src/ai/plan";
import { avgPerWeek, changeLine, weightView } from "../src/calc/weight";
import { epochDay } from "../src/dates";
import { demoBackup } from "../src/demo";
import type { PlanExercise, PlanPhase, PlanWorkout, WorkoutPlan } from "../src/model";
import { addWeight, deleteWeight, getState, importBackup, planOf, profileOf, savePlan } from "../src/store";
import { Catalog, guessMuscle, link, normalize, phaseColor, workoutMuscles } from "../src/workouts/catalog";
import { chime } from "../src/workouts/feedback";
import {
  burnedKcal, clock, dayOf, defaultDays, exercisesFor, formatWeight, isCounted, isFinished, isTimed, minutesIn, mondayOf, movesIn,
  nextWorkoutDay, phaseIndexForWeek, sanitize, setCounts, setTarget, target, totalWeeks, weekDays, weekOf, weeksForMonths, workoutStreak,
  type ActiveWorkout,
} from "../src/workouts/schedule";
import { wvm } from "../src/ui/workouts/vm";

const ex = (name: string, sets = 3, kcal = 20): PlanExercise => ({ name, sets, reps: "10", weightKg: 0, restSec: 60, kcal, technique: "техника", notes: "" });
const workout = (day: number, title: string): PlanWorkout => ({
  dayOfWeek: day, title, location: "Дома", durationMin: 45, kcal: 200, warmup: "разминка", exercises: [ex("Приседания"), ex("Отжимания")], cooldown: "заминка",
});
const phase = (name: string, start: number, end: number): PlanPhase => ({
  name, weekStart: start, weekEnd: end, focus: "фокус", progression: "+1 повтор", workouts: [workout(1, `Пн ${name}`), workout(3, `Ср ${name}`), workout(5, `Пт ${name}`)],
});
// 2026-11-16 is a Monday.
const monday = epochDay(new Date(2026, 10, 16));
const plan: WorkoutPlan = { title: "План", overview: "", phases: [phase("A", 1, 4), phase("B", 5, 8)], startEpochDay: monday, trainingDays: [1, 3, 5] };

describe("расписание плана", () => {
  it("недели и фазы", () => {
    expect(totalWeeks(plan)).toBe(8);
    expect(weekOf(plan, monday - 1)).toBe(0);
    expect(weekOf(plan, monday)).toBe(1);
    expect(weekOf(plan, monday + 6)).toBe(1);
    expect(weekOf(plan, monday + 7)).toBe(2);
    expect(phaseIndexForWeek(plan, 4)).toBe(0);
    expect(phaseIndexForWeek(plan, 5)).toBe(1);
    expect(phaseIndexForWeek(plan, 9)).toBeNull();
    expect(isFinished(plan, monday + 56)).toBe(true);
    expect(isFinished(plan, monday + 49)).toBe(false);
  });

  it("день недели и фаза", () => {
    expect(dayOf(plan, monday).workouts.map((w) => w.workout.title)).toEqual(["Пн A"]);
    expect(dayOf(plan, monday + 1).workouts).toHaveLength(0);
    expect(dayOf(plan, monday + 28 + 2).workouts.map((w) => w.workout.title)).toEqual(["Ср B"]);
    expect(weekDays(plan, monday + 3)).toHaveLength(7);
    expect(mondayOf(monday + 6)).toBe(monday);
  });

  it("следующая тренировка пропускает сделанные дни", () => {
    expect(nextWorkoutDay(plan, monday, new Set([monday]))?.day).toBe(monday + 2);
  });

  it("недели в месяцах", () => {
    expect(weeksForMonths(1)).toBe(4);
    expect(weeksForMonths(3)).toBe(13);
    expect(weeksForMonths(12)).toBe(52);
  });

  it("фазы идут подряд без пропусков", () => {
    const fixed = sanitize({ ...plan, phases: [phase("B", 6, 10), phase("A", 1, 3)] }, 13);
    expect(fixed.phases.map((p) => p.name)).toEqual(["A", "B"]);
    expect(fixed.phases[0].weekStart).toBe(1);
    expect(fixed.phases[fixed.phases.length - 1].weekEnd).toBe(13);
    for (let i = 1; i < fixed.phases.length; i++) expect(fixed.phases[i].weekStart).toBe(fixed.phases[i - 1].weekEnd + 1);
    for (const p of fixed.phases) expect(p.weekEnd).toBeGreaterThanOrEqual(p.weekStart);
  });

  it("фаз больше, чем недель", () => {
    const fixed = sanitize({ ...plan, phases: [1, 2, 3, 4, 5, 6].map((i) => phase(`P${i}`, i, i)) }, 4);
    expect(fixed.phases).toHaveLength(4);
    expect(fixed.phases.map((p) => p.weekStart)).toEqual([1, 2, 3, 4]);
  });

  it("числа ограничиваются", () => {
    const crazy = { ...phase("A", 1, 4), workouts: [{ ...workout(9, "x"), exercises: [{ ...ex("y", 50), restSec: 9999 }] }] };
    const w = sanitize({ ...plan, phases: [crazy] }, 4).phases[0].workouts[0];
    expect(w.dayOfWeek).toBe(7);
    expect(w.exercises[0].sets).toBe(10);
    expect(w.exercises[0].restSec).toBe(600);
  });

  it("ответ ИИ разбирается, даже в ```", () => {
    const json = JSON.stringify({
      title: "Сила", overview: "о", generalTips: ["пей воду"], phases: [{
        name: "Втягивание", weekStart: 1, weekEnd: 4, focus: "техника", progression: "+1 повтор", workouts: [{
          dayOfWeek: 1, title: "Всё тело", location: "Дома", durationMin: 40, kcal: 250, warmup: "суставы", cooldown: "растяжка",
          exercises: [{ name: "Приседания", sets: 3, reps: "12–15", weightKg: 0, restSec: 60, kcal: 40, technique: "спина прямая", notes: "" }],
        }],
      }],
    });
    const p = parsePlan("```json\n" + json + "\n```", 4);
    expect(p.title).toBe("Сила");
    expect(p.phases[0].workouts[0].exercises[0].reps).toBe("12–15");
    expect(totalWeeks(p)).toBe(4);
    expect(Object.keys(PLAN_SCHEMA)).toContain("properties");
  });

  it("сожжённые калории по сделанным подходам", () => {
    const w = workout(1, "t");
    const half: ActiveWorkout = {
      phaseIndex: 0, workoutIndex: 0, week: 1, epochDay: 0, startedAt: 0, step: 0, exercises: [
        { name: "a", sets: [1, 2, 3].map(() => ({ reps: "", weightKg: "", done: true })) },
        { name: "b", sets: [1, 2, 3].map(() => ({ reps: "", weightKg: "", done: false })) },
      ],
    };
    expect(burnedKcal(w, half)).toBe(20 + 160);
    const none = { ...half, exercises: half.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, done: false })) })) };
    expect(burnedKcal(w, none)).toBe(0);
    expect(setCounts(half)).toEqual([3, 6]);
  });

  it("форматирование", () => {
    expect(clock(90)).toBe("1:30");
    expect(clock(3605)).toBe("1:00:05");
    expect(formatWeight(0)).toBe("");
    expect(formatWeight(22.5)).toBe("22.5");
    expect(formatWeight(20)).toBe("20");
    expect(target(ex("x"))).toBe("3 × 10 · отдых 1:00");
  });

  it("дни по умолчанию", () => {
    for (let n = 1; n <= 7; n++) expect(defaultDays(n)).toHaveLength(n);
  });
});

describe("шаги тренировки", () => {
  it("повторы — верхнее число", () => {
    expect(setTarget("8–10").reps).toBe(10);
    expect(setTarget("12").reps).toBe(12);
    const leg = setTarget("10 на ногу");
    expect(leg.reps).toBe(10);
    expect(leg.suffix).toBe("на ногу");
    expect(isTimed(setTarget("8-12"))).toBe(false);
  });

  it("подходы на время", () => {
    expect(setTarget("20 сек").seconds).toBe(20);
    expect(setTarget("30–45 сек").seconds).toBe(45);
    expect(setTarget("2 мин").seconds).toBe(120);
    expect(setTarget("60 с").seconds).toBe(60);
    expect(isTimed(setTarget("1 мин"))).toBe(true);
  });

  it("расстояние и свободный текст — без счётчика", () => {
    const km = setTarget("1 км");
    expect(isTimed(km)).toBe(false);
    expect(isCounted(km)).toBe(false);
    expect(isCounted(setTarget("до отказа"))).toBe(false);
  });

  it("минуты и движения разминки", () => {
    const t = "5 минут: марш на месте, круги руками, наклоны, подъёмы на носки.";
    expect(minutesIn(t)).toBe(5);
    expect(movesIn(t)).toEqual(["Марш на месте", "Круги руками", "Наклоны", "Подъёмы на носки"]);
    expect(minutesIn("Суставная гимнастика")).toBe(5);
    expect(movesIn("Суставная гимнастика")).toEqual([]);
    expect(minutesIn("8–10 минут лёгкого кардио")).toBe(10);
  });

  it("сигнал короткий и мягкий", () => {
    const pcm = chime(44_100, 0.55);
    expect(pcm.length).toBe(33_075);
    const peak = Math.max(...Array.from(pcm, (v) => Math.abs(v))) * 32_767;
    expect(peak).toBeGreaterThan(3_000);
    expect(peak).toBeLessThan(20_000);
    expect(Math.abs(pcm[pcm.length - 1]) * 32_767).toBeLessThan(1_000);
  });
});

describe("серия тренировок", () => {
  it("без плана — недели хотя бы с одной тренировкой", () => {
    const today = epochDay(new Date(2026, 10, 27)); // Friday
    const s = workoutStreak(null, new Set([today - 7, today - 14, today - 30]), today);
    expect(s.weeks).toBe(2);
    expect(s.lastWeeks).toHaveLength(8);
    expect(s.lastWeeks[7]).toBe("DONE");
  });

  it("с планом — пропуск рвёт серию", () => {
    const today = monday + 21 + 1; // Tuesday of week 4
    const done = new Set([monday, monday + 2, monday + 4, monday + 7, monday + 9, monday + 11, monday + 14, monday + 18]);
    const s = workoutStreak(plan, done, today);
    expect(s.weeks).toBe(0); // last week missed Wednesday
    expect(s.lastWeeks.slice(-3)).toEqual(["DONE", "DONE", "MISSED"]);
  });
});

describe("каталог упражнений", () => {
  const cat = new Catalog([
    { id: 207, en: "Dumbbell Bench Press", group: "CHEST", equipment: ["DUMBBELLS"], images: ["ek/a.png", "ek/b.png"] },
    { id: 232, en: "Dumbbell Squat", ru: "Приседания с гантелями", group: "LEGS", equipment: ["DUMBBELLS"] },
  ]);
  it("название без регистра, «ё» и знаков", () => {
    expect(normalize("  Жим «лёжа», гантели! ")).toBe("жим лежа гантели");
    expect(link({ ...ex("приседания с гантелями") }, cat)).toMatchObject({ catalogId: 232, muscle: "LEGS" });
    expect(link({ ...ex("Что-то своё"), catalogId: 207 }, cat)).toMatchObject({ catalogId: 207, muscle: "CHEST" });
  });
  it("группа мышц по словам", () => {
    expect(guessMuscle("Планка")).toBe("ABS");
    expect(guessMuscle("Болгарские выпады")).toBe("LEGS");
    expect(guessMuscle("Подтягивания")).toBe("BACK");
    expect(guessMuscle("Отжимания")).toBe("CHEST");
    expect(guessMuscle("Бег трусцой")).toBe("CARDIO");
    expect(guessMuscle("Нечто")).toBe("FULLBODY");
  });
  it("мышцы тренировки и цвет фазы", () => {
    expect(workoutMuscles([{ ...ex("Бёрпи"), muscle: "FULLBODY" }, { ...ex("Жим"), muscle: "CHEST" }], cat)).toEqual(["CHEST", "BACK", "LEGS"]);
    expect(phaseColor({ ...phase("A", 1, 4), effort: "4–5" })).toBe("var(--water)");
    expect(phaseColor({ ...phase("A", 1, 4), effort: "7–8" })).toBe("var(--fat)");
    expect(phaseColor({ ...phase("A", 1, 4), effort: "" })).toBe("var(--accent)");
  });
});

describe("хранение", () => {
  it("правка «только в этот день» меняет один день", async () => {
    await importBackup(demoBackup(new Date(2026, 10, 18, 12)));
    await savePlan(plan);
    await wvm.editExercises(0, 0, monday, false, (l) => l.filter((_, i) => i !== 0));
    let p = planOf(getState())!;
    expect(exercisesFor(p, 0, 0, monday).map((e) => e.name)).toEqual(["Отжимания"]);
    expect(exercisesFor(p, 0, 0, monday + 7).map((e) => e.name)).toEqual(["Приседания", "Отжимания"]);
    // «во всей фазе» drops this day's own edit
    await wvm.editExercises(0, 0, monday, true, (l) => [...l, ex("Планка")]);
    p = planOf(getState())!;
    expect(exercisesFor(p, 0, 0, monday + 7).map((e) => e.name)).toEqual(["Отжимания", "Планка"]);
    expect(p.dayOverrides).toEqual({});
  });

  it("один вес в день, анкета берёт последний по дате", async () => {
    await importBackup(demoBackup(new Date(2026, 10, 18, 12)));
    const updatedAt = profileOf(getState())!.updatedAt;
    const day = epochDay(new Date(2026, 10, 18));
    await addWeight(84.04, day);
    await addWeight(83.96, day);
    expect(getState().data.weights.filter((w) => w.epochDay === day).map((w) => w.kg)).toEqual([84]);
    expect(profileOf(getState())!.weightKg).toBe(84);
    await addWeight(90, day - 40); // an old weigh-in doesn't change the current weight
    expect(profileOf(getState())!.weightKg).toBe(84);
    const id = getState().data.weights.find((w) => w.epochDay === day)!.id;
    await deleteWeight(id);
    expect(profileOf(getState())!.weightKg).toBe(84.6); // the demo's weigh-in five days earlier (today's 84.3 was replaced)
    expect(profileOf(getState())!.updatedAt).toBe(updatedAt);
  });
});

describe("вес: расчёты", () => {
  it("среднее в неделю и строка изменения", () => {
    expect(avgPerWeek([{ day: 0, kg: 86 }, { day: 3, kg: 85 }])).toBeNull();
    expect(avgPerWeek([{ day: 0, kg: 86 }, { day: 14, kg: 84.6 }])).toBeCloseTo(-0.7);
    const day = epochDay(new Date(2026, 10, 7));
    expect(changeLine([
      { id: 1, epochDay: day, createdAt: 0, kg: 86 }, { id: 2, epochDay: day + 14, createdAt: 0, kg: 84.6 },
    ])).toBe("−1,4 кг с 7 ноября · в среднем −0,7 кг в неделю");
  });

  it("периоды окна «Вес»", () => {
    const today = epochDay(new Date(2026, 11, 22));
    const pts = [{ day: today - 40, kg: 86 }, { day: today - 10, kg: 85 }, { day: today - 2, kg: 84 }];
    const m = weightView("MONTH", 0, pts, today);
    expect(m.title).toBe("декабрь 2026");
    expect(m.value).toBe(84.5);
    expect(m.valueLabel).toBe("среднее за месяц");
    expect(m.canPrev).toBe(true);
    expect(m.canNext).toBe(false);
    const y = weightView("YEAR", 0, pts, today);
    expect(y.points.map((p) => p.kg)).toEqual([86, 84.5]);
    expect(y.valueLabel).toBe("дек: среднее за месяц");
    expect(weightView("DAY", -1, pts, today).valueLabel).toBe("в этот день взвешивания не было");
  });
});
