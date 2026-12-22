import { describe, expect, it } from "vitest";
import { STEPS, type Recovery, addCheck, answer, canAsk, checkDue, fromWeek, lockOf, markDone, movesFor, parseRecovery, recoveryActive, recoveryFor, recoveryOf, shortMoves, wide } from "../src/calc/recovery";
import { ISSUES, issuesOf, womanRules } from "../src/calc/women";
import { epochDay } from "../src/dates";
import { DEFAULT_PROFILE, type PlanExercise, type Profile, type WorkoutPlan } from "../src/model";
import { Catalog, type CatalogExercise } from "../src/workouts/catalog";
import { catalogFor, cleanedPlan, moveCheck, moveFor } from "../src/workouts/safety";
import { WOMEN } from "../src/workouts/women";
import raw from "../src/workouts/catalog.json";

const today = epochDay();
const w = (x: Record<string, unknown> = {}) => ({ ...DEFAULT_PROFILE, sex: "FEMALE", age: 30, heightCm: 165, weightKg: 60, activity: "LIGHT", goal: "HEALTH", ...x }) as Profile;
const born = (weeks: number, x = {}) => w({ womanState: "POSTPARTUM", birthDay: today - weeks * 7, cesarean: false, ...x });
const cat = new Catalog([...(raw as CatalogExercise[]), ...WOMEN]);
const start = parseRecovery(undefined);
const ex = (name: string, catalogId: number, muscle = "ABS"): PlanExercise => ({ name, sets: 3, reps: "12", weightKg: 0, restSec: 60, kcal: 20, technique: "", notes: "", catalogId, muscle });
const idOf = (move: string) => WOMEN.find((x) => x.move === move)!.id;
const plan = (list: PlanExercise[], day: PlanExercise[] = []) => ({ title: "", overview: "", phases: [{ name: "", weekStart: 1, weekEnd: 4, focus: "", progression: "", workouts: [{ dayOfWeek: 1, title: "", location: "Дома", durationMin: 40, kcal: 100, warmup: "", cooldown: "", exercises: list }] }], ...(day.length ? { dayOverrides: { k: day } } : {}) }) as unknown as WorkoutPlan;

describe("ступени восстановления", () => {
  it("каждое упражнение ступени разрешено с её первой недели, со всеми отметками", () => {
    for (const cesarean of [false, true]) for (const s of STEPS) {
      const all = Object.fromEntries(ISSUES.map((i) => [i.id, true]));
      const p = born(fromWeek(s.no, cesarean), { cesarean, ...all }), ok = moveCheck(p)!;
      const r = { ...start, step: s.no, doctorOk: true };
      for (const m of [...movesFor(p, r), ...shortMoves(p)]) {
        expect(WOMEN.some((x) => x.move === m), m).toBe(true);
        expect(ok(m, idOf(m)), `${s.no} ${m}`).toBe(true);
      }
    }
  });
  it("дальше только со сроком и врачом", () => {
    expect(lockOf(1, born(0), start)).toBeNull();
    expect(lockOf(2, born(4), { ...start, doctorOk: true })).toEqual({ kind: "week", week: 6 });
    expect(lockOf(2, born(7, { cesarean: true }), { ...start, doctorOk: true })).toEqual({ kind: "week", week: 8 });
    expect(lockOf(2, born(9), start)).toEqual({ kind: "doctor" });
    expect(lockOf(4, born(11), { ...start, doctorOk: true })).toEqual({ kind: "week", week: 12 });
    expect(lockOf(2, w({ diastasis: true }), { ...start, doctorOk: true })).toBeNull();
  });
  it("переход по самочувствию, а не раньше открытия ступени", () => {
    let r: Recovery = { ...start, doctorOk: true };
    for (let i = 0; i < 6; i++) r = markDone(markDone(r, today - i), today - i);
    expect(r.onStep).toBe(6);
    expect(canAsk(born(3), r)).toBe(false);
    expect(canAsk(born(9), r)).toBe(true);
    expect(canAsk(born(9), { ...r, doctorOk: false })).toBe(false);
    expect(answer(r, ["leak"])).toMatchObject({ step: 1, onStep: 0 });
    expect(answer(r, [])).toMatchObject({ step: 2, onStep: 0 });
    expect(answer({ ...r, step: 4 }, [])).toMatchObject({ step: 4, finished: true });
    expect(markDone(start, today, true)).toMatchObject({ onStep: 0, done: [today] });
  });
  it("кому показывать; следующие роды начинают сначала", () => {
    expect(recoveryFor(w())).toBe(false);
    expect(recoveryFor(w({ diastasis: true }))).toBe(true);
    expect(recoveryFor(w({ womanState: "PREGNANT", pregnancyStartDay: today - 70, diastasis: true }))).toBe(false);
    expect(recoveryActive(born(40), start)).toBe(false);
    expect(recoveryActive(born(40, { diastasis: true }), { ...start, finished: true })).toBe(true);
    const old = JSON.stringify({ step: 4, doctorOk: true, birth: today - 800 });
    expect(recoveryOf(old, born(1))).toMatchObject({ step: 1 });
    expect(recoveryOf(old, born(1)).doctorOk).toBeUndefined();
    expect(parseRecovery("{плохо")).toMatchObject({ step: 1, done: [] });
  });
  it("массаж шва только после осмотра врача", () => {
    const p = born(9, { scar: true, cesarean: true });
    expect(movesFor(p, start)).not.toContain("scar");
    expect(movesFor(p, { ...start, doctorOk: true })).toContain("scar");
  });
});

describe("диастаз", () => {
  it("два пальца — обычное, больше или выпуклость — нет", () => {
    expect(wide({ day: 1, fingers: 2, bulge: false })).toBe(false);
    expect(wide({ day: 1, fingers: 3, bulge: false })).toBe(true);
    expect(wide({ day: 1, fingers: 1, bulge: true })).toBe(true);
  });
  it("напоминание измерить", () => {
    expect(checkDue(born(3), start)).toBe(false);
    expect(checkDue(born(9), start)).toBe(true);
    const r = addCheck(start, { day: today - 14, fingers: 3, bulge: false });
    expect(checkDue(born(9), r)).toBe(true);
    expect(checkDue(born(9), addCheck(r, { day: today, fingers: 3, bulge: false }))).toBe(false);
  });
  it("запреты действуют и через годы, и при кормлении", () => {
    for (const p of [w({ diastasis: true }), born(9, { diastasis: true }), born(40, { diastasis: true })]) {
      const ok = moveCheck(p)!;
      for (const m of ["crunch", "plank_low", "legraise", "bicycle", "burpee", "situp", "vup", "deadlift", "toe_tap"] as const) expect(ok(m), m).toBe(false);
      for (const m of ["tva", "bridge", "birddog", "squat_chair", "pushup_wall"] as const) expect(ok(m), m).toBe(true);
    }
    expect(moveCheck(w({ sex: "MALE", diastasis: true }))).toBeNull();
    expect(issuesOf(w({ womanState: "PREGNANT", pregnancyStartDay: today - 70, diastasis: true }))).toEqual([]);
  });
  it("план чистится сразу, вместе с правками на один день", () => {
    const p = w({ diastasis: true }), ok = moveCheck(p)!;
    const list = [ex("Скручивания", idOf("crunch")), ex("Ягодичный мостик", idOf("bridge"), "LEGS")];
    const r = cleanedPlan(plan(list, list), p, cat)!;
    const got = r.phases[0].workouts[0].exercises;
    expect(got).toHaveLength(2);
    expect(got[1].name).toBe("Ягодичный мостик");
    expect([...got, ...r.dayOverrides!.k].every((e) => ok(moveFor(e, cat), e.catalogId))).toBe(true);
    expect(cleanedPlan(plan([list[1]]), p, cat)).toBeNull();
    expect(cleanedPlan(plan(list), w(), cat)).toBeNull();
    expect(cleanedPlan(plan(list), born(9, { diastasis: true }), cat)).toBeNull(); // the old plan is blocked as a whole
  });
  it("ИИ знает о диастазе и не получает бытовые движения", () => {
    expect(womanRules(w({ diastasis: true }))).toContain("ДИАСТАЗ");
    expect(womanRules(w())).not.toContain("ДИАСТАЗ");
    const keep = catalogFor(w(), cat);
    expect(keep(WOMEN.find((x) => x.move === "bed_up")!)).toBe(false);
    expect(keep(WOMEN.find((x) => x.move === "tva")!)).toBe(true);
  });
});
