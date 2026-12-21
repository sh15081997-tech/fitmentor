// «Итоги недели»: what the AI gets, the safety limits on its answer, applying it, and the weekly reminder.
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CORRECTION_SCHEMA, correctionTarget, correctionUser, healthText, parseCorrection, plannedLast7, reviewDue, runCorrection, type WeekInput,
} from "../src/ai/correction";
import { setKey } from "../src/ai/keys";
import { epochDay } from "../src/dates";
import { demoBackup } from "../src/demo";
import type { PlanPhase, Profile } from "../src/model";
import { analysisOf, getState, importBackup, planOf, profileOf, setPref } from "../src/store";
import { Catalog } from "../src/workouts/catalog";
import { wvm } from "../src/ui/workouts/vm";

const NOW = new Date(2026, 11, 22, 12, 0);
const TODAY = epochDay(NOW);

function weekInput(comment = ""): WeekInput {
  const s = getState();
  const plan = planOf(s)!;
  const { week, targetIndex } = correctionTarget(plan, TODAY);
  const from = TODAY - 6;
  const water = new Map<number, number>();
  for (const w of s.data.water) if (w.epochDay >= from) water.set(w.epochDay, (water.get(w.epochDay) ?? 0) + w.ml);
  return {
    profile: profileOf(s)!, analysis: analysisOf(s), plan, week, targetIndex,
    logs: s.data.workoutLogs.filter((l) => l.epochDay >= from).sort((a, b) => a.epochDay - b.epochDay),
    plannedDays: plannedLast7(plan, TODAY), food: s.data.food.filter((f) => f.epochDay >= from), waterByDay: water,
    weights: s.data.weights.filter((w) => w.epochDay >= TODAY - 30), health: s.data.healthDays.filter((h) => h.epochDay >= from && h.epochDay <= TODAY),
    comment, today: TODAY,
  };
}

const answer = (phase: PlanPhase, kcal: number) => JSON.stringify({
  summary: "Неделя прошла хорошо.", achievements: ["8 тренировок"], changes: ["Приседания: 14 → 16 кг"], nutritionAdvice: "Пейте больше воды.",
  dailyCalories: kcal, proteinG: 999, fatG: 5, carbsG: 250,
  phase: { ...phase, name: "Другое имя", weekStart: 99, weekEnd: 100, workouts: phase.workouts.map((w) => ({ ...w, exercises: w.exercises.map((e, i) => (i === 0 ? { ...e, weightKg: e.weightKg + 2 } : e)) })) },
});

describe("что получает ИИ", () => {
  it("анкета, нормы, фаза, тренировки по подходам, питание по дням, вес, шаги, комментарий", async () => {
    await importBackup(demoBackup(NOW));
    const w = weekInput("болело колено");
    const u = correctionUser(w);
    expect(u.startsWith("АНКЕТА\n")).toBe(true);
    expect(u).toContain("ТЕКУЩИЕ НОРМЫ\n2140 ккал, белки 151 г");
    expect(u).toMatch(/Сейчас неделя \d+ из \d+\. Скорректируй фазу \d+ «/);
    expect(u).toContain("Фаза в JSON:\n{\"name\":");
    expect(u).toMatch(/ТРЕНИРОВКИ ЗА 7 ДНЕЙ \(выполнено \d+ из \d+ запланированных\)/);
    expect(u).toMatch(/\n {2}· .+: цель .+; факт: /);
    expect(u.split("\n").filter((l) => /^2026-12-\d\d: (нет записей|\d+ ккал)/.test(l))).toHaveLength(7);
    expect(u).toContain("2026-12-22: 84.3 кг");
    expect(u).toContain("БРАСЛЕТ\nДанные браслета за 7 дн.");
    expect(u).toContain("- Шаги: ");
    expect(u.trimEnd().endsWith("КОММЕНТАРИЙ ПОЛЬЗОВАТЕЛЯ К НЕДЕЛЕ: болело колено")).toBe(true);
    expect(healthText([])).toBe("Данных с браслета нет.");
    expect(CORRECTION_SCHEMA.required).toEqual(["summary", "achievements", "changes", "nutritionAdvice", "dailyCalories", "proteinG", "fatG", "carbsG", "phase"]);
  });
});

describe("защита ответа ИИ", () => {
  it("калории в пределах ±15% и не ниже минимума, недели и имя фазы прежние", () => {
    const s = getState();
    const plan = planOf(s)!;
    const p = profileOf(s)!;
    const a = analysisOf(s)!;
    const ph = plan.phases[0];
    const up = parseCorrection(answer(ph, 4000), ph, a, p);
    expect(up.dailyCalories).toBe(Math.round(2140 * 1.15));
    expect(up.oldCalories).toBe(2140);
    expect([up.proteinG, up.fatG]).toEqual([400, 20]);
    expect(up.phase).toMatchObject({ name: ph.name, weekStart: ph.weekStart, weekEnd: ph.weekEnd });
    const down = parseCorrection(answer(ph, 900), ph, { ...a, dailyCalories: 1600 }, { ...p, sex: "MALE" } as Profile);
    expect(down.dailyCalories).toBe(1500);
    expect(() => parseCorrection(JSON.stringify({ summary: "x", phase: { ...ph, workouts: [] } }), ph, a, p)).toThrow();
  });
});

describe("разбор недели и применение", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ИИ отвечает по частям, план и нормы меняются только после «Применить»", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    await setKey("DEEPSEEK", "sk-test-0000000000000000");
    await setPref("ai_provider", "DEEPSEEK");
    await setPref("cmodel_DEEPSEEK_CORRECTION", "deepseek-pro");
    const plan = planOf(getState())!;
    const { targetIndex } = correctionTarget(plan, TODAY);
    const reply = answer(plan.phases[targetIndex], 2000);
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      const half = Math.floor(reply.length / 2);
      const text = [reply.slice(0, half), reply.slice(half)].map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join("")
        + `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`;
      return new Response(text, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }));
    const progress: number[] = [];
    const r = await runCorrection({ provider: "DEEPSEEK", prefs: getState().prefs }, weekInput(), new Catalog([]), (n) => progress.push(n));
    expect(progress.length).toBeGreaterThan(0);
    expect(bodies[0].stream).toBe(true);
    expect(r).toMatchObject({ targetPhaseIndex: targetIndex, dailyCalories: 2000, applied: false });

    // Through the screen's state: weight recorded, then «Отклонить» keeps the plan, «Применить» changes it.
    await wvm.startCorrection(84.0, "");
    expect(getState().data.weights.find((w) => w.epochDay === TODAY)?.kg).toBe(84);
    expect(wvm.corr.kind).toBe("review");
    await wvm.finishCorrection(false);
    expect(analysisOf(getState())!.dailyCalories).toBe(2140);
    expect(JSON.parse(getState().data.reviews[0].json).applied).toBe(false);

    await wvm.startCorrection(null, "");
    await wvm.finishCorrection(true);
    const after = planOf(getState())!;
    expect(after.phases[targetIndex].workouts[0].exercises[0].weightKg).toBe(plan.phases[targetIndex].workouts[0].exercises[0].weightKg + 2);
    expect(analysisOf(getState())!.dailyCalories).toBe(2000);
    expect(getState().data.reviews).toHaveLength(2);
    expect(JSON.parse(getState().data.reviews[1].json).applied).toBe(true);
    expect(wvm.corr.kind).toBe("idle");
    vi.useRealTimers();
  });

  it("без ключа — понятная ошибка", async () => {
    await setPref("ai_provider", undefined);
    await wvm.startCorrection(null, "");
    expect(wvm.corr).toEqual({ kind: "error", message: "ИИ не подключён. Добавьте ключ в разделе «Профиль → ИИ»." });
    wvm.clearCorrectionError();
  });
});

describe("напоминание раз в неделю", () => {
  it("через 7 дней после начала плана или прошлых итогов", () => {
    const plan = { ...planOf(getState())!, startEpochDay: TODAY - 10 };
    expect(reviewDue(plan, null, TODAY)).toBe(true);
    expect(reviewDue({ ...plan, startEpochDay: TODAY - 3 }, null, TODAY)).toBe(false);
    const threeDaysAgo = new Date(2026, 11, 19, 20, 0).getTime();
    expect(reviewDue(plan, threeDaysAgo, TODAY)).toBe(false);
    expect(reviewDue(plan, new Date(2026, 11, 15, 9, 0).getTime(), TODAY)).toBe(true);
    expect(reviewDue(null, null, TODAY)).toBe(false);
    expect(reviewDue({ ...plan, startEpochDay: TODAY - 7 * 60 }, null, TODAY)).toBe(false); // the program is over
  });
});
