// State of the «Тренировки» tab (ui/workouts/WorkoutsViewModel.kt + ai/PlanGenerator.kt). One object for the whole
// app, so the plan request, the rest timer and the open screen survive switching tabs.
import { useLayoutEffect, useState } from "preact/hooks";
import { correctionTarget, plannedLast7, runCorrection, type CorrectionResult } from "../../ai/correction";
import { generatePlan } from "../../ai/plan";
import { AiError } from "../../ai/client";
import { parseProvider } from "../../ai/providers";
import { weeksOf } from "../../calc/paces";
import { planFor, planUnsafe, planWeeks } from "../../calc/women";
import { epochDay } from "../../dates";
import * as db from "../../db";
import type { PlanExercise, PlanWorkout, SetResult, WorkoutPlan, WorkoutResult } from "../../model";
import {
  addReview, addWeight, addWorkoutLog, analysisOf, deleteWorkoutLog, getState, planOf, profileOf, saveAnalysisQuiet, saveProfileQuiet, savePlan,
} from "../../store";
import { loadCatalog } from "../../workouts/catalog";
import { restOver, setOver, unlockAudio } from "../../workouts/feedback";
import {
  burnedKcal, dayKey, exercisesFor, formatWeight, mondayOf, setCounts, type ActiveWorkout, type WorkoutRef,
} from "../../workouts/schedule";

export type Route =
  | { name: "overview" }
  | { name: "setup" }
  | { name: "full" }
  | { name: "detail"; pi: number; wi: number; day: number }
  | { name: "session" }
  | { name: "history" }
  | { name: "weekly" }
  | { name: "library" }
  | { name: "celebrate" };

export type CorrectionState =
  | { kind: "idle" } | { kind: "running"; chars: number } | { kind: "review"; result: CorrectionResult } | { kind: "error"; message: string };

export type GenState = { kind: "idle" } | { kind: "running"; chars: number; startedAt: number } | { kind: "error"; message: string };

/** Shown on the celebration screen right after a workout is saved. */
export interface FinishedSummary { title: string; minutes: number; setsDone: number; setsTotal: number; kcal: number; totalWorkouts: number }

const ACTIVE_KEY = "activeWorkout";

class WorkoutsVm {
  route: Route = { name: "overview" };
  loaded = false;
  active: ActiveWorkout | null = null;
  lastFinished: FinishedSummary | null = null;
  gen: GenState = { kind: "idle" };
  corr: CorrectionState = { kind: "idle" };
  /** Time (ms) when the current rest ends; null when not resting. */
  restEndsAt: number | null = null;
  /** Timed set: when it ends; null when not running. */
  setEndsAt: number | null = null;
  /** Timed set on pause: ms left. */
  setPausedLeft: number | null = null;

  private listeners = new Set<() => void>();
  private restTimer = 0;
  private setTimer = 0;

  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
  private emit() { this.listeners.forEach((l) => l()); }

  async init() {
    if (this.loaded) return;
    this.active = (await db.getKv<ActiveWorkout | null>(ACTIVE_KEY)) ?? null;
    this.loaded = true;
    this.emit();
  }

  go(r: Route) {
    this.route = r;
    this.emit();
    window.scrollTo({ top: 0 });
  }

  get sound() { return getState().prefs.workout_sound !== "false"; }

  // ---------------------------------------------------------------- plan

  async generate(days: number[], wishes: string, focus: string[] | null, doctorOk = false) {
    if (this.gen.kind === "running") return;
    const s = getState();
    const p0 = profileOf(s);
    if (!p0) return;
    const p = focus ? { ...p0, focusMuscles: focus } : p0;
    if (focus && focus.join() !== p0.focusMuscles.join()) await saveProfileQuiet(p);
    const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
    this.gen = { kind: "running", chars: 0, startedAt: Date.now() };
    this.go({ name: "overview" });
    try {
      if (!provider) throw new AiError("ИИ не подключён. Добавьте ключ в разделе «Профиль → ИИ».");
      if (planFor(p) !== "NONE" && !doctorOk) throw new AiError("Сначала спросите врача, можно ли вам сейчас тренироваться.");
      const totalWeeks = planWeeks(p, weeksOf(p));
      const catalog = await loadCatalog();
      const plan = await generatePlan({ provider, prefs: getState().prefs }, p, analysisOf(getState()), days, wishes, totalWeeks, catalog, (chars) => {
        if (this.gen.kind === "running") { this.gen = { ...this.gen, chars }; this.emit(); }
      });
      await savePlan({
        ...plan, doctorOk, startEpochDay: mondayOf(epochDay()), trainingDays: [...days].sort((a, b) => a - b), createdAt: Date.now(),
        profileUpdatedAt: profileOf(getState())?.updatedAt ?? p.updatedAt,
      });
      this.gen = { kind: "idle" };
    } catch (e) {
      this.gen = { kind: "error", message: e instanceof AiError ? e.message : `Ошибка: ${(e as Error)?.message ?? e}` };
    }
    this.emit();
  }

  clearGenError() {
    if (this.gen.kind === "error") { this.gen = { kind: "idle" }; this.emit(); }
  }

  // ---------------------------------------------------------------- «Итоги недели» (PlanCorrector)

  /** Records today's weight (when given and new), then asks the AI to review the week. */
  async startCorrection(weightKg: number | null, comment: string) {
    if (this.corr.kind === "running") return;
    if (weightKg != null) {
      const today = epochDay();
      const latest = [...getState().data.weights].sort((a, b) => b.epochDay - a.epochDay)[0];
      if (!latest || latest.epochDay !== today || latest.kg !== Math.round(weightKg * 10) / 10) await addWeight(weightKg);
    }
    this.corr = { kind: "running", chars: 0 };
    this.emit();
    try {
      const s = getState();
      const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
      const profile = profileOf(s);
      if (!profile) throw new AiError("Сначала заполните анкету.");
      const plan = planOf(s);
      if (!plan) throw new AiError("Сначала создайте план тренировок.");
      if (planUnsafe(profile, plan)) throw new AiError("Прежний план сейчас не подходит. Сначала составьте новый.");
      if (!provider) throw new AiError("ИИ не подключён. Добавьте ключ в разделе «Профиль → ИИ».");
      const today = epochDay();
      const { week, targetIndex } = correctionTarget(plan, today);
      const from = today - 6;
      const waterByDay = new Map<number, number>();
      for (const w of s.data.water) if (w.epochDay >= from) waterByDay.set(w.epochDay, (waterByDay.get(w.epochDay) ?? 0) + w.ml);
      const catalog = await loadCatalog();
      const result = await runCorrection({ provider, prefs: s.prefs }, {
        profile, analysis: analysisOf(s), plan, week, targetIndex,
        logs: s.data.workoutLogs.filter((l) => l.epochDay >= from).sort((a, b) => a.epochDay - b.epochDay || a.startedAt - b.startedAt),
        plannedDays: plannedLast7(plan, today),
        food: s.data.food.filter((f) => f.epochDay >= from),
        waterByDay,
        weights: s.data.weights.filter((w) => w.epochDay >= today - 30),
        health: s.data.healthDays.filter((h) => h.epochDay >= from && h.epochDay <= today),
        comment: comment.trim(),
        today,
      }, catalog, (chars) => {
        if (this.corr.kind === "running") { this.corr = { kind: "running", chars }; this.emit(); }
      });
      this.corr = { kind: "review", result };
    } catch (e) {
      this.corr = { kind: "error", message: e instanceof AiError ? e.message : `Ошибка: ${(e as Error)?.message ?? e}` };
    }
    this.emit();
  }

  /** Applies (or just records) the reviewed correction. */
  async finishCorrection(apply: boolean) {
    if (this.corr.kind !== "review") return;
    const r = this.corr.result;
    if (apply) {
      const plan = planOf(getState());
      if (plan && r.targetPhaseIndex >= 0 && r.targetPhaseIndex < plan.phases.length) {
        const phases = [...plan.phases];
        phases[r.targetPhaseIndex] = r.phase;
        await savePlan({ ...plan, phases });
      }
      const a = analysisOf(getState());
      if (a) await saveAnalysisQuiet({ ...a, dailyCalories: r.dailyCalories, proteinG: r.proteinG, fatG: r.fatG, carbsG: r.carbsG, createdAt: Date.now() });
    }
    await addReview(r.week, JSON.stringify({ ...r, applied: apply }));
    this.corr = { kind: "idle" };
    this.emit();
  }

  clearCorrectionError() {
    if (this.corr.kind === "error") { this.corr = { kind: "idle" }; this.emit(); }
  }

  /** Screenshot tool: a ready correction without calling the AI. */
  showCorrectionForDemo(result: CorrectionResult) {
    this.corr = { kind: "review", result };
    this.emit();
  }

  /** A plan workout; during its session — with the exercises of that day (edited «только в этот день»). */
  workoutAt(pi: number, wi: number, day?: number): PlanWorkout | null {
    const p = planOf(getState());
    const w = p?.phases[pi]?.workouts[wi];
    if (!p || !w) return null;
    const d = day ?? (this.active && this.active.phaseIndex === pi && this.active.workoutIndex === wi ? this.active.epochDay : undefined);
    return d == null ? w : { ...w, exercises: exercisesFor(p, pi, wi, d) };
  }

  /**
   * Changes a workout's exercises. [forPhase] = «во всей фазе» (the phase template; this day's own
   * edit is dropped so it follows the phase), otherwise «только в этот день».
   */
  async editExercises(pi: number, wi: number, day: number, forPhase: boolean, change: (l: PlanExercise[]) => PlanExercise[]) {
    const p = planOf(getState());
    if (!p) return;
    const key = dayKey(day, pi, wi);
    const changed = change(exercisesFor(p, pi, wi, day));
    let np: WorkoutPlan;
    if (forPhase) {
      const overrides = { ...(p.dayOverrides ?? {}) };
      delete overrides[key];
      np = {
        ...p,
        phases: p.phases.map((ph, i) => (i !== pi ? ph : { ...ph, workouts: ph.workouts.map((w, j) => (j === wi ? { ...w, exercises: changed } : w)) })),
        dayOverrides: overrides,
      };
    } else {
      np = { ...p, dayOverrides: { ...(p.dayOverrides ?? {}), [key]: changed } };
    }
    await savePlan(np);
  }

  // ---------------------------------------------------------------- session

  startSession(ref: WorkoutRef, day: number, week: number) {
    unlockAudio();
    this.skipRest(false);
    this.stopSetTimer(false);
    this.updateActive({
      phaseIndex: ref.phaseIndex, workoutIndex: ref.workoutIndex, week, epochDay: day, startedAt: Date.now(), step: 0,
      exercises: ref.workout.exercises.map((e) => ({
        name: e.name, sets: Array.from({ length: e.sets }, (): SetResult => ({ reps: "", weightKg: formatWeight(e.weightKg), done: false })),
      })),
    });
    this.go({ name: "session" });
  }

  private updateSet(ei: number, si: number, f: (s: SetResult) => SetResult) {
    const a = this.active;
    if (!a) return;
    this.updateActive({
      ...a, exercises: a.exercises.map((ex, i) => (i !== ei ? ex : { ...ex, sets: ex.sets.map((s, j) => (j === si ? f(s) : s)) })),
    });
  }

  /** Steps: 0 = warm-up, 1..n = exercises, n + 1 = cool-down. */
  goTo(step: number) {
    const a = this.active;
    if (!a) return;
    this.stopSetTimer(false);
    this.skipRest(false);
    this.updateActive({ ...a, step: Math.min(a.exercises.length + 1, Math.max(0, step)) });
  }

  nextStep = () => { if (this.active) this.goTo(this.active.step + 1); };

  /** «Назад»: undoes the last done set of this exercise; with none — the previous step. */
  stepBack = () => {
    const a = this.active;
    if (!a) return;
    this.stopSetTimer(false);
    this.skipRest(false);
    const ei = a.step - 1;
    const sets = a.exercises[ei]?.sets ?? [];
    let last = -1;
    sets.forEach((s, i) => { if (s.done) last = i; });
    if (last >= 0) this.updateSet(ei, last, (s) => ({ ...s, done: false }));
    else this.goTo(a.step - 1);
  };

  /**
   * Marks the next set of exercise [ei] done with what was actually made. The weight carries on to the
   * sets still ahead. After the last set the workout moves on; rest starts unless the next step is the cool-down.
   */
  completeSet(ei: number, reps: string, weightKg: string) {
    unlockAudio();
    const a = this.active;
    if (!a) return;
    this.stopSetTimer(false);
    const ex = a.exercises[ei];
    if (!ex) return;
    const si = ex.sets.findIndex((s) => !s.done);
    if (si < 0) return;
    const sets = ex.sets.map((s, i) => (i === si ? { ...s, reps, weightKg, done: true } : i > si && !s.done ? { ...s, weightKg } : s));
    const lastSet = sets.every((s) => s.done);
    const next = lastSet ? ei + 2 : a.step;
    this.updateActive({ ...a, exercises: a.exercises.map((e, i) => (i === ei ? { ...e, sets } : e)), step: next });
    const rest = this.workoutAt(a.phaseIndex, a.workoutIndex)?.exercises[ei]?.restSec ?? 0;
    if (rest > 0 && next <= a.exercises.length) this.startRest(rest);
    else this.skipRest();
  }

  startSetTimer(seconds: number) {
    unlockAudio();
    this.runSetTimer(seconds * 1000);
  }

  pauseSetTimer = () => {
    if (this.setEndsAt == null) return;
    clearTimeout(this.setTimer);
    this.setPausedLeft = Math.max(0, this.setEndsAt - Date.now());
    this.setEndsAt = null;
    this.emit();
  };

  resumeSetTimer = () => {
    if (this.setPausedLeft != null) this.runSetTimer(this.setPausedLeft);
  };

  private runSetTimer(ms: number) {
    clearTimeout(this.setTimer);
    this.setPausedLeft = null;
    const end = Date.now() + ms;
    this.setEndsAt = end;
    this.emit();
    const a = this.active;
    if (!a) return;
    const ei = a.step - 1;
    const text = this.workoutAt(a.phaseIndex, a.workoutIndex)?.exercises[ei]?.reps ?? "";
    this.setTimer = window.setTimeout(() => {
      this.setEndsAt = null;
      setOver(this.sound);
      const weight = this.active?.exercises[ei]?.sets.find((s) => !s.done)?.weightKg ?? "";
      this.completeSet(ei, text, weight);
    }, Math.max(0, end - Date.now()));
  }

  stopSetTimer(emit = true) {
    clearTimeout(this.setTimer);
    this.setEndsAt = null;
    this.setPausedLeft = null;
    if (emit) this.emit();
  }

  /** Warm-up / cool-down timer end: only the signal. */
  signalTimerEnd = () => setOver(this.sound);

  private startRest(seconds: number) {
    this.restEndsAt = Date.now() + seconds * 1000;
    this.scheduleRestEnd();
  }

  addRest(seconds: number) {
    if (this.restEndsAt == null) return;
    this.restEndsAt += seconds * 1000;
    this.scheduleRestEnd();
  }

  skipRest = (emit = true) => {
    clearTimeout(this.restTimer);
    this.restEndsAt = null;
    if (emit) this.emit();
  };

  private scheduleRestEnd() {
    clearTimeout(this.restTimer);
    const end = this.restEndsAt;
    this.emit();
    if (end == null) return;
    this.restTimer = window.setTimeout(() => {
      this.restEndsAt = null;
      restOver(this.sound);
      this.emit();
    }, Math.max(0, end - Date.now()));
  }

  async finishSession(rating: number, comment: string) {
    const a = this.active;
    if (!a) return;
    const workout = this.workoutAt(a.phaseIndex, a.workoutIndex);
    const phaseName = planOf(getState())?.phases[a.phaseIndex]?.name ?? "";
    const [done, total] = setCounts(a);
    const result: WorkoutResult = { phaseIndex: a.phaseIndex, workoutIndex: a.workoutIndex, exercises: a.exercises, rating, comment: comment.trim() };
    const finishedAt = Date.now();
    const kcal = burnedKcal(workout, a);
    const before = getState().data.workoutLogs.length;
    await addWorkoutLog({
      epochDay: a.epochDay, startedAt: a.startedAt, finishedAt, title: workout?.title ?? "Тренировка", phaseName, week: a.week, kcal,
      setsDone: done, setsTotal: total, json: JSON.stringify(result),
    });
    this.skipRest(false);
    this.stopSetTimer(false);
    this.updateActive(null);
    this.lastFinished = {
      title: workout?.title ?? "Тренировка", minutes: Math.floor((finishedAt - a.startedAt) / 60_000), setsDone: done, setsTotal: total, kcal,
      totalWorkouts: before + 1,
    };
    this.go({ name: "celebrate" });
  }

  discardSession() {
    this.stopSetTimer(false);
    this.skipRest(false);
    this.updateActive(null);
    this.go({ name: "overview" });
  }

  deleteLog(id: number) { void deleteWorkoutLog(id); }

  private updateActive(v: ActiveWorkout | null) {
    this.active = v;
    void db.setKv(ACTIVE_KEY, v);
    this.emit();
  }
}

export const wvm = new WorkoutsVm();

export function useWvm(): WorkoutsVm {
  const [, tick] = useState(0);
  useLayoutEffect(() => wvm.subscribe(() => tick((n) => n + 1)), []);
  return wvm;
}
