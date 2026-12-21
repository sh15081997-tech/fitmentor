import { describe, expect, it } from "vitest";
import { buildForecast, localAnalysis } from "../src/calc/forecast";
import * as Paces from "../src/calc/paces";
import { DEFAULT_PROFILE, type Profile } from "../src/model";

// Male, 30, 177 cm, 80 kg, light activity: BMR 1761.25, TDEE 2421.72 (values worked out by hand from Paces.kt).
const p: Profile = { ...DEFAULT_PROFILE, name: "Тест", age: 30, heightCm: 177, weightKg: 80, goal: "LOSE_WEIGHT", targetWeightKg: 73.5 };

describe("Paces", () => {
  it("three formula paces, fast to comfort", () => {
    const f = Paces.formula(p);
    expect(f.map((o) => o.pace)).toEqual(["FAST", "MEDIUM", "COMFORT"]);
    expect(f[1]).toEqual({ pace: "MEDIUM", dailyCalories: 1760, proteinG: 144, fatG: 64, carbsG: 152, kgPerWeek: -0.6, weeks: 11 });
    expect(f[0].dailyCalories).toBe(1540);
    expect(f[0].weeks).toBe(9);
    expect(f[2].dailyCalories).toBe(1980);
    expect(f[2].weeks).toBe(17);
  });

  it("never below the minimum calories and never faster than 1 % a week", () => {
    const o = Paces.clamp(p, { pace: "FAST", dailyCalories: 1000, proteinG: 0, fatG: 0, carbsG: 0, kgPerWeek: -2, weeks: 0 });
    expect(o.dailyCalories).toBeGreaterThanOrEqual(1500);
    expect(o.kgPerWeek).toBeGreaterThanOrEqual(-0.8);
  });

  it("slider limits and the default", () => {
    expect(Paces.maxRate(p)).toBeCloseTo(0.8, 6);
    expect(Paces.defaultRate(p)).toBeCloseTo(0.6, 6);
    expect(Paces.tooSlow(p, 0.2)).toBe(true);
    expect(Paces.paceOf(p, 0.7)).toBe("FAST");
    expect(Paces.weeksForRate(p, 0.5)).toBe(13);
  });

  it("verdict of the user's own term", () => {
    expect(Paces.verdict(p)).toBe("REALISTIC"); // 6.5 kg in 13 weeks
    expect(Paces.verdict({ ...p, goalWeeks: 6 })).toBe("DANGEROUS");
    expect(Paces.verdict({ ...p, goalWeeks: 10 })).toBe("HARD");
  });

  it("checks of the questionnaire", () => {
    expect(Paces.goalErrors({ ...p, targetWeightKg: 85 })[0]).toContain("меньше текущего (80 кг)");
    expect(Paces.basicErrors({ ...p, name: " " })).toEqual(["Укажите имя"]);
  });
});

describe("local analysis and forecast", () => {
  it("the slider pace wins", () => {
    const a = localAnalysis({ ...p, paceKgPerWeek: 0.5 });
    expect(a.weeklyWeightChangeKg).toBe(-0.5);
    expect(a.paces).toHaveLength(3);
    expect(a.termVerdict).toBe("REALISTIC");
  });

  it("medium pace without a slider value", () => {
    expect(localAnalysis(p).dailyCalories).toBe(1760);
  });

  it("forecast marks", () => {
    const f = buildForecast(p, localAnalysis(p), new Date(2026, 11, 21))!;
    expect(f.totalWeeks).toBe(11);
    expect(f.points.map((x) => x.label)).toEqual(["Сегодня", "Через неделю", "Через месяц", "Цель"]);
    expect(f.points[2].weightKg).toBe(77.6);
    expect(f.points[3].weightKg).toBe(73.5);
  });
});
