// Made-up data for screenshots and checks (only in the development build, via ?demo).
import { makeBackup } from "./backup";
import { epochDay } from "./dates";
import { DEFAULT_PROFILE, type Profile } from "./model";
import { importBackup, snoozeBackup } from "./store";

export function demoBackup(now = new Date(), prefs: Record<string, string> = {}): string {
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
  return makeBackup(
    {
      profiles: [{ id: 1, json: JSON.stringify(profile), analysisJson: JSON.stringify(analysis) }],
      plans: [], workoutLogs: [], food, myFoods: [], water, weights, reviews: [], healthDays: [], achievements: [], advisorFavorites: [],
    },
    prefs,
    t,
  );
}

export async function loadDemo() {
  const params0 = new URLSearchParams(location.search);
  const theme = params0.has("dark") ? "DARK" : "LIGHT";
  await importBackup(demoBackup(new Date(), { appearance: JSON.stringify({ theme, accent: "GREEN", textSize: "NORMAL", simpleGraphics: false }) }));
  const params = new URLSearchParams(location.search);
  // ?demo&nudge shows the weekly backup reminder.
  if (params.has("nudge")) {
    const { setKv } = await import("./db");
    await setKv("lastBackupAt", 0);
    location.replace(location.pathname + "?demo-done" + location.hash);
  } else {
    await snoozeBackup(7);
  }
}
