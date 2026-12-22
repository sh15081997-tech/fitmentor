import { describe, expect, it, vi } from "vitest";
import { cycleNow, cycleForAi, lighter, periods, predicted, stats } from "../src/calc/cycle";
import { dailyCalories, macros, minCalories, tdee, waterMl } from "../src/calc/nutrition";
import * as Paces from "../src/calc/paces";
import { extra, planFor, planUnsafe, planWeeks, pregnancyWeek, sanitizeWoman, stateLabel, trimester, womanErrors, womanState } from "../src/calc/women";
import { epochDay } from "../src/dates";
import { isIos, speechSupported } from "../src/food/scan";
import { DEFAULT_PROFILE, type PlanExercise, type Profile, type WorkoutPlan } from "../src/model";
import { entryMove, moveFor, safePlan, moveCheck, catalogFor } from "../src/workouts/safety";
import { MOVES } from "../src/motion/moves";
import { shapes } from "../src/motion/draw";
import { bounds, frame } from "../src/motion/rig";
import { Catalog, type CatalogExercise } from "../src/workouts/catalog";
import { WOMEN } from "../src/workouts/women";
import raw from "../src/workouts/catalog.json";

const today = epochDay();
const w = (x: Record<string, unknown> = {}): Profile => ({ ...DEFAULT_PROFILE, sex: "FEMALE", age: 30, heightCm: 165, weightKg: 60, activity: "LIGHT", goal: "HEALTH", ...x }) as Profile;
const preg = (week: number, x = {}) => w({ womanState: "PREGNANT", pregnancyStartDay: today - week * 7, prePregnancyKg: 60, weightKg: 60 + week / 3, ...x });
const feed = (days: number, x = {}) => w({ womanState: "BREASTFEEDING", birthDay: today - days, feeding: "FULL", ...x });
const cat = new Catalog([...(raw as CatalogExercise[]), ...WOMEN]);
const ex = (name: string, catalogId = 0, muscle = "LEGS"): PlanExercise => ({ name, sets: 3, reps: "12", weightKg: 20, restSec: 60, kcal: 20, technique: "", notes: "", catalogId, muscle });
const planOf = (list: PlanExercise[]): WorkoutPlan => ({ title: "", overview: "", phases: [{ name: "", weekStart: 1, weekEnd: 4, focus: "", progression: "", workouts: [{ dayOfWeek: 1, title: "", location: "Дома", durationMin: 40, kcal: 100, warmup: "", cooldown: "", exercises: list }] }] }) as unknown as WorkoutPlan;

describe("беременность и кормление", () => {
  it("прибавки по таблице Роспотребнадзора", () => {
    expect([8, 20, 30].map((n) => extra(preg(n)).kcal)).toEqual([0, 250, 350]);
    expect([13, 14, 27, 28].map(trimester)).toEqual([1, 2, 2, 3]);
    expect(extra(feed(60))).toEqual({ kcal: 500, proteinG: 40, waterMl: 700 });
    expect(extra(feed(240)).kcal).toBe(450);
    expect(extra(feed(60, { feeding: "MIXED" })).kcal).toBe(300);
    expect(extra(w()).kcal).toBe(0);
    expect(extra({ ...preg(30), sex: "MALE" }).kcal).toBe(0);
  });
  it("срок идёт сам", () => {
    expect(pregnancyWeek(preg(20), today + 14)).toBe(22);
    expect(stateLabel(preg(22))).toBe("Беременность, 22 недели");
  });
  it("нормы: прибавка сверху, вес до беременности, без дефицита", () => {
    const base = tdee(w());
    expect(Math.round(tdee(preg(20)) - base)).toBe(250);
    expect(dailyCalories(preg(30))).toBeGreaterThanOrEqual(minCalories(preg(30)));
    expect(dailyCalories(preg(30, { goal: "LOSE_WEIGHT" }))).toBeGreaterThanOrEqual(minCalories(preg(30)));
    expect(minCalories(feed(60))).toBe(1800);
    expect(waterMl(feed(60))).toBeGreaterThan(waterMl(w()));
    expect(macros(preg(30), dailyCalories(preg(30))).proteinG).toBeGreaterThanOrEqual(90);
  });
  it("похудение запрещено при беременности и первые 8 недель, потом медленно", () => {
    expect(sanitizeWoman(preg(10, { goal: "LOSE_WEIGHT", targetWeightKg: 55 }))).toMatchObject({ goal: "HEALTH", targetWeightKg: null });
    expect(sanitizeWoman(feed(30, { goal: "LOSE_WEIGHT" })).goal).toBe("HEALTH");
    const late = feed(90, { goal: "LOSE_WEIGHT", weightKg: 90, targetWeightKg: 80 });
    expect(sanitizeWoman(late).goal).toBe("LOSE_WEIGHT");
    expect(Paces.maxLoss(late)).toBe(0.5);
  });
  it("после года «недавно родила» заканчивается, дата обязательна", () => {
    expect(womanState(w({ womanState: "POSTPARTUM", birthDay: today - 400 }))).toBe("NONE");
    expect(womanErrors(w({ womanState: "BREASTFEEDING" }))).toHaveLength(1);
    expect(womanErrors(feed(-3))).toHaveLength(1);
  });
  it("план: срок до родов, старый план блокируется", () => {
    expect(planWeeks(preg(30), 24)).toBe(10);
    expect(planFor(feed(60))).toBe("AFTER_BIRTH");
    expect(planUnsafe(preg(10), planOf([]))).toBe(true);
    expect(planUnsafe(w(), planOf([]))).toBe(false);
  });
});

describe("безопасность упражнений", () => {
  it("опасное при беременности заменяется, подходящее остаётся", () => {
    const p = preg(20);
    const r = safePlan(planOf([ex("Скручивания", 176, "ABS"), ex("Приседания до стула", 1019), ex("Прыжки на ящик", 93), ex("Жим лёжа", 39, "CHEST"), ex("Непонятное упражнение", 0, "BACK")]), p, cat);
    const list = r.phases[0].workouts[0].exercises;
    const ok = moveCheck(p)!;
    expect(list).toHaveLength(5);
    expect(list.every((e) => ok(moveFor(e, cat), e.catalogId))).toBe(true);
    expect(new Set(list.map((e) => e.name)).size).toBe(5);
    expect(list[0].weightKg).toBe(0);
    expect(r.madeFor).toBe("PREGNANT");
  });
  it("каталог для ИИ без опасных", () => {
    const keep = catalogFor(preg(20), cat);
    const names = cat.items.filter(keep);
    expect(names.length).toBeGreaterThan(80);
    expect(names.some((e) => /crunch|jump|sit-up|running|sled|barbell (dead|squat|full)/i.test(e.en))).toBe(false);
    expect(cat.items.filter(catalogFor({ ...w(), sex: "MALE" }, cat)).every((e) => e.id <= 1000)).toBe(true);
  });
  it("через полгода после родов и без особого состояния правил нет", () => {
    expect(moveCheck(feed(200))).toBeNull();
    expect(moveCheck(w())).toBeNull();
    expect(moveCheck(feed(30))!("crunch")).toBe(false);
    expect(moveCheck(feed(120))!("pushup")).toBe(true);
    expect(moveCheck(feed(120))!("squat_jump")).toBe(false);
  });
});

describe("рисунки движений", () => {
  it("есть у каждого упражнения каталога", () => {
    expect(cat.items.filter((e) => !entryMove(e) || !(entryMove(e)! in MOVES)).map((e) => e.en || e.ru)).toEqual([]);
  });
  it("рисуются без ошибок в числах", () => {
    for (const m of Object.values(MOVES)) {
      expect(bounds(m).every(Number.isFinite)).toBe(true);
      for (const ph of [0, 0.2, 0.47, 0.8]) for (const s of shapes(m, frame(m, ph), true)) expect(s.d).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("цикл", () => {
  const days = [0, 1, 2, 3, 28, 29, 30, 31, 32, 56, 57].map((d) => today - 57 + d);
  it("периоды, средние, прогноз", () => {
    expect(periods(days).map((p) => p.length)).toEqual([4, 5, 2]);
    expect(stats(days)).toMatchObject({ cycle: 28, period: 5, own: true });
    expect(cycleNow(days)).toMatchObject({ day: 2, phase: "PERIOD", inDays: 27 });
    expect(predicted(days).has(today + 27)).toBe(true);
    expect(cycleNow([])).toBeNull();
    expect(cycleNow([today - 32])!.phase).toBe("LATE");
  });
  it("лёгкий вариант и передача ИИ только с разрешения", () => {
    expect(lighter([ex("а")])[0]).toMatchObject({ sets: 2, weightKg: 16 });
    expect(cycleForAi(JSON.stringify({ days }))).toBe("");
    expect(cycleForAi(JSON.stringify({ days, share: true }))).toContain("день 2");
  });
});

describe("голос на айфоне", () => {
  it("распознавание браузера не используется на iPhone и iPad", () => {
    expect(isIos({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 } as Navigator)).toBe(true);
    expect(isIos({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 } as Navigator)).toBe(true);
    expect(isIos({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", platform: "Win32", maxTouchPoints: 0 } as Navigator)).toBe(false);
    vi.stubGlobal("navigator", { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 5 });
    expect(speechSupported()).toBe(false);
    vi.unstubAllGlobals();
  });
});
