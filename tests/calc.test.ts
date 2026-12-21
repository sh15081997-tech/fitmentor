// The same numbers as the Android formulas (worked out by hand from domain/*.kt).
import { describe, expect, it } from "vitest";
import { expectedSpend, forDay, goalOf, projected, spent, value } from "../src/calc/balance";
import { dayNorm, energyToday, stepsKcal, usual } from "../src/calc/energy";
import { bmr, dailyCalories, macros, waterMl, weeklyChangeKg } from "../src/calc/nutrition";
import { epochDay, dateOf } from "../src/dates";
import { DEFAULT_PROFILE, type Profile } from "../src/model";
import { int, plural, liters } from "../src/format";

const p: Profile = {
  ...DEFAULT_PROFILE, name: "Тест", sex: "MALE", age: 29, heightCm: 182, weightKg: 86, activity: "MODERATE",
  trainingDaysPerWeek: 3, sessionMinutes: 55, goal: "LOSE_WEIGHT", targetWeightKg: 78,
};

describe("нормы", () => {
  it("обмен веществ и дневная норма", () => {
    expect(bmr("MALE", 86, 182, 29)).toBe(1857.5);
    expect(bmr("FEMALE", 60, 165, 30)).toBeCloseTo(1320.25);
    // 1857.5 × 1.55 × 0.8 = 2303.3 → 2300
    expect(dailyCalories(p)).toBe(2300);
    expect(macros(p, 2300)).toEqual({ proteinG: 155, fatG: 69, carbsG: 265 }); // (2300 − 620 − 621) / 4 = 264.75
    // 30 × 86 + 400 = 2980 → 3000
    expect(waterMl(p)).toBe(3000);
    expect(weeklyChangeKg(p)).toBe(-0.6);
  });

  it("цель дефицита и ожидаемый расход", () => {
    // Rest 1858 (roundToInt(1857.5)) + activity roundToInt(1857.5 × 0.55) = 1022
    expect(expectedSpend(p, 86, null)).toBe(2880);
    // 0.63 × 7700 / 7 = 693 → 690
    expect(goalOf(p, { weeklyWeightChangeKg: -0.63 } as any, 2880, 2140)).toBe(690);
    // Manual norms: the gap between spend and norm
    expect(goalOf(p, { weeklyWeightChangeKg: -0.63, manual: true } as any, 2880, 2140)).toBe(740);
  });

  it("норма дня с тренировками", () => {
    expect(dayNorm(p, 2140, 233, false, 0)).toEqual({ kcal: 2140, carbsG: 233, delta: 0, note: null });
    const add = dayNorm({ ...p, addWorkoutKcal: true }, 2140, 233, true, 320);
    // session 5 × 86 × 55 / 60 = 394, average 394 × 3 / 7 = 169 → 2140 − 169 + 320
    expect(add).toEqual({ kcal: 2291, carbsG: 271, delta: 151, note: "+320 ккал за тренировку" });
    const more = dayNorm({ ...p, moreOnTrainingDays: true }, 2140, 233, true, 0);
    // swing 320, training day + 320 × 4 / 7 = 183
    expect(more.kcal).toBe(2323);
    expect(more.note).toBe("день тренировки");
  });
});

describe("баланс дня", () => {
  it("расход до текущего часа и прогноз на вечер", () => {
    const now = new Date(2026, 11, 17, 12, 0, 0);
    const today = epochDay(now);
    const b = forDay({
      day: today, today, now, p, a: { dailyCalories: 2140, carbsG: 233, weeklyWeightChangeKg: -0.63 } as any, weightKg: 86, eaten: 1027,
      healthDays: [], workoutsByDay: new Map(),
    });
    expect(b.energy.restSoFar).toBe(929); // 1858 × 0.5
    expect(spent(b)).toBe(929);
    expect(value(b)).toBe(929 - 1027);
    expect(projected(b)).toBe(2880 - 1027);
    expect(b.goal).toBe(690);
    expect(b.gain).toBe(false);
  });

  it("шаги и обычная активность", () => {
    expect(stepsKcal(8000, 86)).toBe(344);
    const e = energyToday("MALE", 86, 182, 29, 1, null, 8000, [], [{ title: "", kcal: 300, startedAt: 0, finishedAt: 0 }]);
    expect(e.stepsKcal).toBe(344);
    const days = [1, 2, 3, 4, 5].map((i) => ({ epochDay: 100 - i, steps: 10000, distanceKm: null, activeKcal: null, sleepMinutes: null, restingHr: null, hrAvg: null, updatedAt: 0 }));
    expect(usual(days, new Map(), 86, 100)).toEqual({ kcal: 430, days: 5 });
    expect(usual(days.slice(0, 4), new Map(), 86, 100)).toBeNull();
  });
});

describe("даты и числа", () => {
  it("номер дня как в Android", () => {
    expect(epochDay(new Date(1970, 0, 1, 23, 59))).toBe(0);
    expect(epochDay(new Date(2026, 11, 21, 0, 30))).toBe(20808);
    expect(dateOf(20808).getDate()).toBe(21);
  });
  it("форматы", () => {
    expect(int(1618)).toBe("1\u202F618");
    expect(int(-1200)).toBe("-1\u202F200");
    expect(plural(5, "стакан", "стакана", "стаканов")).toBe("стаканов");
    expect(plural(22, "стакан", "стакана", "стаканов")).toBe("стакана");
    expect(liters(1250)).toBe("1,25 л");
  });
});
