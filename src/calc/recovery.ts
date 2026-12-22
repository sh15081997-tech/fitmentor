// Recovery after birth: four steps, moved on by how she feels, and the belly gap measured at home. Kept in prefs.
import { epochDay } from "../dates";
import type { MoveId } from "../motion/moves";
import type { Profile } from "../model";
import { fields, isPregnant, issuesOf, weeksSinceBirth, womanState, type Issue } from "./women";

export type StepNo = 1 | 2 | 3 | 4;
/** Fingers that fit into the gap: 1 — one or none, 4 — four or more. */
export interface GapCheck { day: number; fingers: number; bulge: boolean }
export interface Recovery {
  step: StepNo;
  /** All four steps are done. */
  finished?: boolean;
  /** Days with a finished session. */
  done: number[];
  /** Sessions made on the current step. */
  onStep: number;
  doctorOk?: boolean;
  checks: GapCheck[];
  /** Hidden from «Главная». */
  hidden?: boolean;
  /** Which birth it is about: a next child starts it anew. */
  birth?: number;
}
const EMPTY: Recovery = { step: 1, done: [], onStep: 0, checks: [] };
export function parseRecovery(json: string | undefined): Recovery {
  try {
    const r = JSON.parse(json ?? "{}") as Partial<Recovery>;
    return {
      ...EMPTY, ...r, step: ([1, 2, 3, 4] as number[]).includes(Number(r.step)) ? (Number(r.step) as StepNo) : 1,
      onStep: Number(r.onStep) || 0, done: Array.isArray(r.done) ? r.done.filter(Number.isFinite) : [], checks: Array.isArray(r.checks) ? r.checks.filter((c) => c && Number.isFinite(c.day)) : [],
    };
  } catch { return { ...EMPTY }; }
}

/** Her recovery as it stands; after another birth everything begins from the first step, the doctor's word too. */
export function recoveryOf(json: string | undefined, p: Profile | null): Recovery {
  const r = parseRecovery(json), birth = (p && fields(p).birthDay) ?? undefined;
  if (birth != null && r.birth != null && birth - r.birth > 200) return { ...EMPTY, hidden: r.hidden, birth };
  return birth != null ? { ...r, birth } : r;
}

export const STEPS: { no: StepNo; name: string; about: string; moves: MoveId[] }[] = [
  { no: 1, name: "Дыхание и тазовое дно", about: "Мягкое начало: снова почувствовать живот и мышцы тазового дна.", moves: ["breathe", "tva", "kegel_lie", "pelvic_tilt", "chin_tuck", "ankle_pump"] },
  { no: 2, name: "Глубокие мышцы живота", about: "Учимся держать живот, пока двигаются руки и ноги.", moves: ["tva", "tva_fours", "kegel_lift", "legslide", "knee_fold", "arm_over", "bridge_squeeze"] },
  { no: 3, name: "Ягодицы, спина и осанка", about: "Сила для того, чтобы носить малыша и не уставать.", moves: ["tva_sit", "kegel_quick", "heel_two", "bridge", "clam", "birddog", "wall_angel"] },
  { no: 4, name: "Возвращение к тренировкам", about: "Движения из обычных тренировок с правильным выдохом.", moves: ["tva_fours", "kegel_quick", "squat_chair", "bridge_march", "plank_side_knee", "pushup_wall", "calf"] },
];
const EXTRA: Record<Issue, MoveId[]> = { diastasis: ["tva_sit"], leak: ["kegel_quick", "knee_squeeze"], backPain: ["cat", "rock"], scar: ["scar"] };
export const SESSIONS_TO_ASK = 6;

/** From which week after the birth a step can open at all; the doctor's word is needed too from step 2. */
export const fromWeek = (step: StepNo, cesarean: boolean) => (step === 1 ? 0 : step === 4 ? (cesarean ? 16 : 12) : cesarean ? 8 : 6);
const gaveBirth = (p: Profile, today: number) => ["BREASTFEEDING", "POSTPARTUM"].includes(womanState(p, today));
/** Weeks after the birth, or null when it was long ago and isn't noted. */
export const birthWeeks = (p: Profile, today = epochDay()) => (gaveBirth(p, today) ? weeksSinceBirth(p, today) : null);

export type Lock = { kind: "week"; week: number } | { kind: "doctor" };
export function lockOf(step: StepNo, p: Profile, r: Recovery, today = epochDay()): Lock | null {
  const w = birthWeeks(p, today), from = fromWeek(step, fields(p).cesarean === true);
  if (w != null && w < from) return { kind: "week", week: from };
  return step > 1 && !r.doctorOk ? { kind: "doctor" } : null;
}

/** The movements for today: the step's own and a few for what bothers her. */
export function movesFor(p: Profile, r: Recovery, today = epochDay()): MoveId[] {
  const list = [...STEPS[r.step - 1].moves];
  for (const i of issuesOf(p, today)) for (const m of EXTRA[i]) if (!list.includes(m) && (m !== "scar" || !lockOf(2, p, r, today))) list.push(m);
  return list;
}
/** The few minutes before an ordinary workout. */
export const shortMoves = (p: Profile): MoveId[] => ["tva", issuesOf(p).includes("leak") ? "kegel_quick" : "kegel_lift", issuesOf(p).includes("backPain") ? "cat" : "birddog"];

/** Who sees the section: gave birth or has a mark; nobody during pregnancy. */
export const recoveryFor = (p: Profile | null, today = epochDay()): boolean =>
  !!p && p.sex === "FEMALE" && !isPregnant(p, today) && (gaveBirth(p, today) || issuesOf(p, today).length > 0);
/** Whether it is current: in the first half year, with a mark, or she has trained by it lately. */
export function recoveryActive(p: Profile | null, r: Recovery, today = epochDay()): boolean {
  if (!recoveryFor(p, today)) return false;
  if (issuesOf(p, today).includes("diastasis")) return true;
  if (r.finished) return false;
  return (birthWeeks(p!, today) ?? 99) < 26 || issuesOf(p, today).length > 0 || r.done.some((d) => today - d < 14);
}

export const doneToday = (r: Recovery, today = epochDay()) => r.done.includes(today);
/** One day counts once. The few minutes before a workout mark the day but don't bring the next step closer. */
export const markDone = (r: Recovery, today = epochDay(), short = false): Recovery =>
  doneToday(r, today) ? r : { ...r, done: [...r.done, today].slice(-400), onStep: r.onStep + (short ? 0 : 1) };
/** Enough sessions, and the next step is open. */
export const canAsk = (p: Profile, r: Recovery, today = epochDay()) =>
  !r.finished && r.onStep >= SESSIONS_TO_ASK && (r.step === 4 || !lockOf((r.step + 1) as StepNo, p, r, today));

export type Symptom = "pain" | "leak" | "bulge" | "heavy";
export const SYMPTOMS: { id: Symptom; label: string }[] = [
  { id: "pain", label: "Боль в животе, шве, спине или тазу" }, { id: "leak", label: "Подтекает моча" },
  { id: "bulge", label: "Живот выпирает посередине" }, { id: "heavy", label: "Тяжесть или давление внизу" },
];
/** Any symptom keeps her on the same step and starts the count again. */
export function answer(r: Recovery, symptoms: Symptom[]): Recovery {
  if (symptoms.length) return { ...r, onStep: 0 };
  return r.step === 4 ? { ...r, finished: true, onStep: 0 } : { ...r, step: (r.step + 1) as StepNo, onStep: 0 };
}

// ---------------------------------------------------------------- the gap

/** Before this week a gap is normal and tells nothing. */
export const checkFrom = (p: Profile) => fromWeek(2, fields(p).cesarean === true);
export const CHECK_EVERY = 14;
export const lastCheck = (r: Recovery): GapCheck | null => r.checks[r.checks.length - 1] ?? null;
export const addCheck = (r: Recovery, c: GapCheck): Recovery =>
  ({ ...r, checks: [...r.checks.filter((x) => x.day !== c.day), c].sort((a, b) => a.day - b.day).slice(-60) });
/** Up to two fingers is usual after a birth; more, or a bulge along the middle, is worth showing to a doctor. */
export const wide = (c: GapCheck) => c.fingers > 2 || c.bulge;
export function checkDue(p: Profile, r: Recovery, today = epochDay()): boolean {
  const w = birthWeeks(p, today), last = lastCheck(r);
  if (w != null && w < checkFrom(p)) return false;
  if (last) return today - last.day >= CHECK_EVERY && (wide(last) || issuesOf(p, today).includes("diastasis"));
  return issuesOf(p, today).includes("diastasis") || w != null;
}
export const fingersText = (n: number) => (n <= 1 ? "1 палец или меньше" : n >= 4 ? "4 пальца и больше" : `${n} пальца`);
