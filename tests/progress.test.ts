// «Прогресс»: the same checks as the Android test ProgressTest, plus muscles, the week balance,
// steps copied by an iPhone shortcut and the steps / achievements storage.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENTS, achievementStats, bestStreak, bucketFor, buildProgress, currentStreak, dec1, delta, deltaPct, earliestDay, exerciseHistory,
  forecast, hm, kgOf, muscleProgress, parseStepsText, previousRange, range, rangeLength, records, repsOf, series, streaks, summary,
  tonnage, tonnes, unlockedIds, weekBalance, weekValues, weeklyTrend,
  type LogData, type ProgressInput, type Totals, type WeightPoint,
} from "../src/calc/progress";
import { epochDay } from "../src/dates";
import { demoBackup } from "../src/demo";
import { DEFAULT_PROFILE, type HealthDayRow, type SetResult } from "../src/model";
import { getState, importBackup, markAchievementsSeen, setSteps, unlockAchievements } from "../src/store";

// 2026-11-16 is a Monday.
const t = epochDay(new Date(2026, 10, 16));
const sets = (n: number, reps: string, kg: string, done = true): SetResult[] => Array.from({ length: n }, () => ({ reps, weightKg: kg, done }));
const log = (day: number, ...ex: [string, SetResult[]][]): LogData => ({ epochDay: day, kcal: 300, minutes: 50, exercises: ex.map(([name, s]) => ({ name, sets: s })) });
const tot = (kcal: number): Totals => ({ kcal, protein: 0, fat: 0, carbs: 0 });
const health = (day: number, steps: number | null): HealthDayRow => ({ epochDay: day, steps, distanceKm: null, activeKcal: null, sleepMinutes: null, restingHr: null, hrAvg: null, updatedAt: 0 });

function input(o: { logs?: LogData[]; food?: Map<number, Totals>; water?: Map<number, number>; weights?: WeightPoint[]; health?: HealthDayRow[] } = {}): ProgressInput {
  return {
    today: t, plan: null, goal: "LOSE_WEIGHT", targetKg: 78, profileKg: 84, kcalNorm: 2200, waterNormMl: 2500,
    logs: o.logs ?? [], food: o.food ?? new Map(), water: o.water ?? new Map(), weights: o.weights ?? [], health: o.health ?? [],
    reviewsApplied: 0, macroNorm: null,
  };
}

describe("расчёты прогресса", () => {
  it("периоды и предыдущий период", () => {
    const w = range("WEEK", t, null);
    expect(rangeLength(w)).toBe(7);
    expect(w.to).toBe(t);
    expect(previousRange(w)).toEqual({ from: t - 13, to: t - 7 });
    expect(range("ALL", t, t - 100).from).toBe(t - 100);
    expect(bucketFor(range("MONTH", t, null))).toBe("DAY");
    expect(bucketFor(range("YEAR", t, null))).toBe("WEEK");
    expect(bucketFor({ from: t - 800, to: t })).toBe("MONTH");
  });

  it("ряды: среднее по дням и сумма по неделям", () => {
    const r = { from: t - 13, to: t };
    const daily = new Map([[t, 10], [t - 1, 20], [t - 8, 5]]);
    const byDay = series(r, daily, "DAY");
    expect(byDay).toHaveLength(14);
    expect(byDay[4].value).toBeNull();
    expect(byDay[5].value).toBe(5);
    expect(byDay[13].value).toBe(10);
    expect(series(r, daily, "WEEK", false).map((p) => p.value)).toEqual([5, 20, 10]);
  });

  it("тоннаж считает только выполненные подходы с весом", () => {
    const l = log(t, ["Жим", [...sets(3, "10", "20"), ...sets(1, "10", "20", false)]], ["Подтягивания", sets(3, "8", "")]);
    expect(tonnage(l)).toBeCloseTo(600, 3);
    expect(repsOf("8–10")).toBe(8);
    expect(kgOf("22,5")).toBe(22.5);
    expect(kgOf("")).toBeNull();
  });

  it("темп веса и прогноз", () => {
    const pts = [0, 1, 2, 3, 4].map((i) => ({ epochDay: t - 28 + i * 7, kg: 86 - i * 0.5 }));
    const trend = weeklyTrend(pts, t)!;
    expect(trend).toBeCloseTo(-0.5, 2);
    expect(forecast(84, 82, trend, t)).toBe(t + 28);
    expect(forecast(84, 86, trend, t)).toBeNull();
    expect(weeklyTrend([{ epochDay: t, kg: 80 }], t)).toBeNull();
  });

  it("серии дней", () => {
    const days = new Set([t, t - 1, t - 2, t - 5, t - 6, t - 7, t - 8]);
    expect(currentStreak(t, (d) => days.has(d))).toBe(3);
    expect(currentStreak(t + 1, (d) => d === t || d === t - 1)).toBe(2);
    expect(bestStreak(days)).toBe(4);
    expect(streaks(input({ water: new Map([[t, 2500], [t - 1, 2600], [t - 2, 1000]]) })).water).toBe(2);
  });

  it("история упражнений и рекорды", () => {
    const logs = [log(t - 14, ["Жим", sets(4, "10", "16")]), log(t - 7, ["Жим", sets(4, "10", "18")]), log(t, ["Жим", [...sets(3, "8", "20"), ...sets(1, "6", "20")]])];
    const h = exerciseHistory(logs);
    expect(h.get("Жим")).toHaveLength(3);
    const r = records(h);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kg: 20, reps: 8, firstKg: 16 });
  });

  it("сводка сравнивает периоды", () => {
    const inp = input({
      logs: [log(t, ["Жим", sets(2, "10", "20")]), log(t - 9, ["Жим", sets(1, "10", "20")])],
      food: new Map([[t, tot(2000)], [t - 1, tot(2400)]]),
      weights: [{ epochDay: t - 6, kg: 85 }, { epochDay: t, kg: 84.2 }],
    });
    const week = range("WEEK", t, earliestDay(inp));
    const now = summary(inp, week), before = summary(inp, previousRange(week));
    expect(now.workouts).toBe(1);
    expect(now.tonnage).toBe(400);
    expect(now.avgKcal).toBe(2200);
    expect(now.weightChange).toBeCloseTo(-0.8, 3);
    expect(before.workouts).toBe(1);
    expect(before.avgKcal).toBeNull();
  });

  it("достижения", () => {
    const logs = Array.from({ length: 10 }, (_, i) => log(t - i * 2, ["Жим", sets(4, "10", String(25 - i))]));
    const inp = input({
      logs,
      food: new Map(Array.from({ length: 7 }, (_, i) => [t - i, tot(2000)] as [number, Totals])),
      weights: [{ epochDay: t - 30, kg: 86.5 }, { epochDay: t, kg: 84 }],
      health: [health(t, 12_000)],
    });
    const ids = unlockedIds(achievementStats(inp));
    for (const id of ["workout_10", "food_7", "minus_2", "steps_10k", "pr"]) expect(ids).toContain(id);
    for (const id of ["tonnage_10", "workout_25", "goal", "plan"]) expect(ids).not.toContain(id);
    expect(ACHIEVEMENTS).toHaveLength(27);
    expect(new Set(ACHIEVEMENTS.map(([a]) => a.id)).size).toBe(27);
  });

  it("подписи и изменения", () => {
    expect(dec1(-0.84)).toBe("−0,8");
    expect(dec1(2)).toBe("2");
    expect(tonnes(8200)).toBe("8,2 т");
    expect(tonnes(640)).toBe("640 кг");
    expect(hm(450)).toBe("7 ч 30 мин");
    expect(delta(5, 5.2, "")).toBe("как раньше");
    expect(delta(7, 4, "")).toBe("+3");
    expect(deltaPct(150, 100)).toBe("+50%");
    expect(deltaPct(5, 0)).toBe("новое");
  });

  it("мышцы за 30 дней: всё тело идёт во все оси", () => {
    const logs = [log(t, ["Жим лёжа", sets(3, "10", "40")], ["Берпи", sets(2, "15", "")]), log(t - 40, ["Присед", sets(5, "10", "50")])];
    const m = muscleProgress(logs, t, (n) => (n === "Жим лёжа" ? "CHEST" : n === "Берпи" ? "FULLBODY" : "LEGS"));
    expect(m.setsByMuscle.get("CHEST")).toBe(5);
    expect(m.setsByMuscle.get("LEGS")).toBe(2);
    expect(m.bestByExercise[0]).toMatchObject({ name: "Жим лёжа", bestKg: 40, sets: 3 });
    expect(m.bestByExercise.find((b) => b.name === "Присед")).toBeUndefined();
  });

  it("неделя калорий: будущие дни пустые, дефицит только по дням с едой", () => {
    const p = { ...DEFAULT_PROFILE, sex: "MALE" as const, age: 30, heightCm: 180, weightKg: 84, goal: "LOSE_WEIGHT" as const };
    const inp = { ...input({ food: new Map([[t, tot(1500)]]) }), today: t + 2 };
    const w = weekBalance(inp, p, null, 0, new Date(2026, 10, 18, 20, 0));
    expect(w.monday).toBe(t);
    expect(w.days.slice(3).every((d) => d == null)).toBe(true);
    expect(w.hasFood).toEqual([true, false, false, false, false, false, false]);
    const v = weekValues(w);
    expect(v[0]).not.toBeNull();
    expect(v[1]).toBeNull();
    expect(w.canGoForward).toBe(false);
  });

  it("экран целиком: график начинается с первой записи", () => {
    const u = buildProgress(input({ weights: [{ epochDay: t - 3, kg: 84 }, { epochDay: t, kg: 83.6 }] }), "YEAR");
    expect(u.range.from).toBe(t - 364);
    expect(u.chart.from).toBe(t - 6);
    expect(u.bucket).toBe("DAY");
    expect(u.weightPoints).toEqual([[t - 3, 84], [t, 83.6]]);
    expect(u.previous).toBeNull();
  });
});

describe("шаги из «Команды»", () => {
  it("разные виды строк", () => {
    const text = ["2026-11-14 8123", "15 нояб. 2026 г., 0:00 — 10 245 шагов", "16.11.2026; 4 500,5"].join("\n");
    expect(parseStepsText(text, t)).toEqual([{ day: t - 2, steps: 8123 }, { day: t - 1, steps: 10245 }, { day: t, steps: 4500 }]);
  });

  it("записи одного дня складываются, будущее отбрасывается", () => {
    const text = "2026-11-16T08:00:00+03:00 1200\n2026-11-16T12:00:00+03:00 3000\n2026-11-20 5000";
    expect(parseStepsText(text, t)).toEqual([{ day: t, steps: 4200 }]);
  });

  it("без года — ближайшая прошедшая дата; одно число — сегодня", () => {
    expect(parseStepsText("20 декабря 9000", t)).toEqual([{ day: epochDay(new Date(2025, 11, 20)), steps: 9000 }]);
    expect(parseStepsText("Nov 15, 2026 7000", t)).toEqual([{ day: t - 1, steps: 7000 }]);
    expect(parseStepsText("6 789", t)).toEqual([{ day: t, steps: 6789 }]);
    expect(parseStepsText("", t)).toEqual([]);
    expect(parseStepsText("привет\nмир", t)).toEqual([]);
  });
});

describe("хранение шагов и достижений", () => {
  it("шаги дописываются в день, данные браслета остаются, пустой день удаляется", async () => {
    await importBackup(demoBackup(new Date(2026, 10, 16, 12, 0), {}, false));
    const today = epochDay(new Date(2026, 10, 16));
    await setSteps([{ day: today, steps: 8000 }, { day: today - 1, steps: 6000 }]);
    expect(getState().data.healthDays.find((h) => h.epochDay === today)?.steps).toBe(8000);
    // a band day from an Android copy keeps its sleep
    const file = JSON.parse(demoBackup(new Date(2026, 10, 16, 12, 0), {}, false));
    file.healthDays = [{ ...health(today - 2, 5000), sleepMinutes: 420 }];
    await importBackup(JSON.stringify(file));
    await setSteps([{ day: today - 2, steps: 9000 }]);
    expect(getState().data.healthDays.find((h) => h.epochDay === today - 2)).toMatchObject({ steps: 9000, sleepMinutes: 420 });
    await setSteps([{ day: today - 2, steps: null }]);
    expect(getState().data.healthDays.find((h) => h.epochDay === today - 2)).toMatchObject({ steps: null, sleepMinutes: 420 });
    await setSteps([{ day: today, steps: 8000 }]);
    await setSteps([{ day: today, steps: null }]);
    expect(getState().data.healthDays.find((h) => h.epochDay === today)).toBeUndefined();
  });

  it("достижение сохраняется один раз и отмечается показанным", async () => {
    await unlockAchievements(["weigh_1", "plan"]);
    const first = getState().data.achievements.find((x) => x.id === "weigh_1")!;
    await unlockAchievements(["weigh_1"]);
    expect(getState().data.achievements.filter((x) => x.id === "weigh_1")).toHaveLength(1);
    expect(getState().data.achievements.find((x) => x.id === "weigh_1")!.unlockedAt).toBe(first.unlockedAt);
    await markAchievementsSeen(["weigh_1"]);
    expect(getState().data.achievements.find((x) => x.id === "weigh_1")!.seen).toBe(true);
    expect(getState().data.achievements.find((x) => x.id === "plan")!.seen).toBe(false);
  });
});
