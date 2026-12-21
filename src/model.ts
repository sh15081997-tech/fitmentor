// Same data as the Android app (data/model/*.kt, data/db/*.kt). Field names must stay identical:
// the backup file is shared between the two apps. Unknown fields are kept as they are.

export type Sex = "MALE" | "FEMALE";
export type ActivityLevel = "SEDENTARY" | "LIGHT" | "MODERATE" | "HIGH" | "VERY_HIGH";
export type Goal = "LOSE_WEIGHT" | "GAIN_MUSCLE" | "KEEP_FIT" | "RECOMP" | "ENDURANCE" | "HEALTH";
export type Pace = "FAST" | "MEDIUM" | "COMFORT";

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, HIGH: 1.725, VERY_HIGH: 1.9,
};

export const GOAL_LABEL: Record<Goal, string> = {
  LOSE_WEIGHT: "Похудеть", GAIN_MUSCLE: "Набрать мышцы", KEEP_FIT: "Держать форму",
  RECOMP: "Рельеф", ENDURANCE: "Выносливость", HEALTH: "Здоровье",
};

export interface GoalEntry { epochDay: number; value: number }
export interface PersonalGoal {
  title: string; kind?: string; exercise?: string; unit?: string; target: number; start?: number | null;
  lowerIsBetter?: boolean; realisticWeeks?: number | null; comment?: string; createdAt?: number; entries?: GoalEntry[];
}

/** Questionnaire. Defaults as in Profile.kt (kotlinx omits nothing: encodeDefaults = true). */
export interface Profile {
  name: string; sex: Sex; age: number; heightCm: number; weightKg: number; waistCm?: number | null;
  workType: string; activity: ActivityLevel; dailySteps?: number | null; sleepHours: number; sleepQuality: string;
  stressLevel: number; smoking: boolean; alcohol: string;
  injuries: string; diseases: string; medications: string;
  fitnessLevel: string; experience: string; currentSports: string; pushUps?: number | null; pullUps?: number | null;
  trainingDaysPerWeek: number; sessionMinutes: number; trainingTime: string;
  locations: string[]; equipment: string[]; otherEquipment: string;
  mealsPerDay: number; dietType: string; allergies: string; dislikedFoods: string;
  goal: Goal; targetWeightKg?: number | null; goalMonths: number; goalNotes: string; goalWeeks?: number | null;
  goalStartEpochDay?: number | null; personalGoal?: PersonalGoal | null;
  obstacles: string[]; cravingTime?: string | null; snackTriggers: string[]; overeating?: string | null;
  foodHabits: string[]; changeWishes: string[]; habitsAnswered: boolean;
  paceKgPerWeek?: number | null; addWorkoutKcal: boolean; moreOnTrainingDays: boolean; focusMuscles: string[];
  updatedAt: number;
  [key: string]: unknown;
}

export const DEFAULT_PROFILE: Profile = {
  name: "", sex: "MALE", age: 0, heightCm: 0, weightKg: 0, waistCm: null,
  workType: "SITTING", activity: "LIGHT", dailySteps: null, sleepHours: 7, sleepQuality: "OK", stressLevel: 3,
  smoking: false, alcohol: "RARE", injuries: "", diseases: "", medications: "",
  fitnessLevel: "BEGINNER", experience: "NONE", currentSports: "", pushUps: null, pullUps: null,
  trainingDaysPerWeek: 3, sessionMinutes: 45, trainingTime: "EVENING",
  locations: ["HOME"], equipment: [], otherEquipment: "",
  mealsPerDay: 3, dietType: "REGULAR", allergies: "", dislikedFoods: "",
  goal: "KEEP_FIT", targetWeightKg: null, goalMonths: 3, goalNotes: "", goalWeeks: null, goalStartEpochDay: null,
  personalGoal: null, obstacles: [], cravingTime: null, snackTriggers: [], overeating: null, foodHabits: [],
  changeWishes: [], habitsAnswered: false, paceKgPerWeek: null, addWorkoutKcal: false, moreOnTrainingDays: false,
  focusMuscles: [], updatedAt: 0,
};

export interface PaceOption { pace: Pace; dailyCalories: number; proteinG: number; fatG: number; carbsG: number; kgPerWeek: number; weeks: number }

export interface ProfileAnalysis {
  summary: string; bmi: number; dailyCalories: number; proteinG: number; fatG: number; carbsG: number; waterMl: number;
  weeklyWeightChangeKg: number; recommendations: string[]; warnings: string[]; byAi: boolean; createdAt: number;
  paces: PaceOption[]; pace?: Pace | null; termVerdict: string; termComment: string; realisticWeeks?: number | null;
  manual: boolean; forWeightKg?: number | null;
  [key: string]: unknown;
}

export interface PlanExercise {
  name: string; sets: number; reps: string; weightKg: number; restSec: number; kcal: number; technique: string; notes: string;
  catalogId?: number; muscle?: string;
}
export interface PlanWorkout { dayOfWeek: number; title: string; location: string; durationMin: number; kcal: number; warmup: string; exercises: PlanExercise[]; cooldown: string }
export interface PlanPhase { name: string; weekStart: number; weekEnd: number; focus: string; progression: string; workouts: PlanWorkout[]; effort?: string }
export interface WorkoutPlan {
  title: string; overview: string; phases: PlanPhase[]; generalTips?: string[]; startEpochDay?: number; trainingDays?: number[];
  createdAt?: number; profileUpdatedAt?: number; dayOverrides?: Record<string, PlanExercise[]>;
  [key: string]: unknown;
}
export interface SetResult { reps: string; weightKg: string; done: boolean }
export interface ExerciseResult { name: string; sets: SetResult[] }
export interface WorkoutResult { phaseIndex: number; workoutIndex: number; exercises: ExerciseResult[]; rating?: number; comment?: string }

// ---- rows of the tables (the backup lists)
export interface ProfileRow { id: number; json: string; analysisJson: string | null }
export interface PlanRow { id: number; json: string }
export interface WorkoutLogRow { id: number; epochDay: number; startedAt: number; finishedAt: number; title: string; phaseName: string; week: number; kcal: number; setsDone: number; setsTotal: number; json: string }
export interface FoodRow {
  id: number; epochDay: number; createdAt: number; meal: string; name: string; grams: number | null; kcal: number;
  protein: number; fat: number; carbs: number; source: string; kcal100?: number | null; p100?: number | null; f100?: number | null;
  c100?: number | null; unit?: string | null; unitGrams?: number | null; amount?: number | null; foodRef?: string | null;
}
export interface MyFoodRow { id: number; name: string; kcal100: number; p100: number; f100: number; c100: number; units: string; favorite: boolean; recipe?: string | null; libRef?: string | null; createdAt: number; lastUsed: number; uses: number }
export interface WaterRow { id: number; epochDay: number; createdAt: number; ml: number }
export interface WeightRow { id: number; epochDay: number; createdAt: number; kg: number }
export interface ReviewRow { id: number; createdAt: number; week: number; json: string }
export interface HealthDayRow { epochDay: number; steps: number | null; distanceKm: number | null; activeKcal: number | null; sleepMinutes: number | null; restingHr: number | null; hrAvg: number | null; updatedAt: number }
export interface AchievementRow { id: string; unlockedAt: number; seen: boolean }
export interface AdvisorFavoriteRow { id: number; createdAt: number; question: string; text: string; quoteIds: string }

export const GLASS_ML = 250;