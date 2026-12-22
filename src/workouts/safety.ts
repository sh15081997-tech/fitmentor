// What may be done in pregnancy and after birth. The AI gets only suitable exercises, and whatever it still writes
// is checked again here. Lists of allowed movements: anything not known to be suitable is replaced.
import { issuesOf, planFor, planUnsafe, weeksSinceBirth, isPregnant, recovering } from "../calc/women";
import { epochDay } from "../dates";
import type { MoveId } from "../motion/moves";
import { moveById, moveByName } from "../motion/match";
import type { PlanExercise, PlanPhase, PlanWorkout, Profile, WorkoutPlan } from "../model";
import { muscleOf, type Catalog, type CatalogExercise, type Muscle } from "./catalog";
import { WOMEN, womanExercise } from "./women";

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean) as MoveId[]);

/** Standing, sitting, on the side and on all fours; no lying flat, jumps, heavy bars, twisting or risk of falling. */
const PREGNANT = set(`
  squat squat_goblet squat_db squat_chair squat_wide wallsit lunge_back split lunge_side stepup hinge_free rdl_db pullthrough
  thrust_free donkey leg_back_fours hydrant birddog kick_back kick_back_cable leg_front leg_side leg_side_cable leg_in_cable
  lie_side_up lie_side_in clam seat_out seat_in seat_ball monster calf calf_db calf_sit legext legcurl_sit legcurl_stand
  bench_incline_db chestpress_seat chestpress_band chestpress_cable fly_cable fly_seat squeeze pushup_wall pushup_incline
  row_db row_one row_seat row_high row_stand row_band pulldown pulldown_straight facepull shrug
  ohp_seat ohp_band lateral lateral_band lateral_seat frontraise reardelt reardelt_band rotate_out rotate_in upright_db
  curl curl_seat curl_cable curl_conc pushdown tri_over tri_over_cable tri_kick wrist wrist_stand
  plank_side_knee pallof cat child hip_circles pelvic_stand kegel_sit breathe_sit walk bike bike_back jack_step
  tva_fours tva_sit kegel_quick kegel_lift bed_up chin_tuck blade_sit rock wall_angel
  butterfly straddle hipflexor calf_wall ham_chair ham_sit glute_sit chest_open chest_back shoulder_cross tri_stretch overhead
  lateral_stretch arm_circles elbow_circles shoulder_circles neck_side neck_front forearm_stretch ankle lean_table ball_hug quad_stand quad_side`);

/** The first 12 weeks after birth: the same and gentle work lying on the back. */
const EARLY = new Set<MoveId>([...PREGNANT, ...set("bridge bridge_loop bridge_march frog pelvic_tilt breathe legslide ham_lie knee_chest knees_chest figure4 twist_seat dog tva kegel_lie heel_two knee_fold arm_over bridge_squeeze knee_squeeze baby_lift ankle_pump scar gap_check")]);

/** Until half a year: everything except what presses hard on the belly and the pelvic floor. */
const NOT_LATER = set(`
  crunch crunch_legs crunch_ball crunch_decline crunch_seat crunch_kneel crunch_side heeltouch situp situp_press vup tuck tuck_bench
  revcrunch legraise legraise_bench flutter bicycle twist twist_bar rollout ball_pike hang_leg hang_knee slam hammer climber spider burpee
  squat_jump jumpbox jumplong jumpside jumptuck jumpsplit jack rope run sled skate buttkick
  deadlift deadlift_sumo squat_bar squat_front squat_over squat_box squat_hack clean snatch pull_high jerk pushpress thruster getup handstand ropeclimb renegade`);

/**
 * Catalog numbers that stay out although their drawing shows a fine movement: done lying on the belly or the back,
 * with a jump, a turn or a heavy load, or with a risk of falling (a bicycle on the road). In pregnancy and 12 weeks after birth.
 */
const NOT_GENTLE_IDS = new Set([5, 6, 24, 82, 86, 135, 173, 203, 216, 218, 303, 326, 353, 405, 409, 417, 426, 497, 524, 536, 641, 648, 649, 650, 651, 768, 769, 802, 818]);
/** The same for the time until half a year after birth. */
const NOT_LATER_IDS = new Set([7, 78, 201, 363, 377, 464, 485, 679]);

export const moveFor = (e: { name?: string; catalogId?: number }, cat?: Catalog): MoveId | null =>
  womanExercise(e.catalogId)?.move ?? moveById(e.catalogId) ?? catMove(e.name, cat) ?? (e.name ? moveByName(e.name) : null);
function catMove(name: string | undefined, cat?: Catalog): MoveId | null {
  const c = name ? cat?.byName(name) : null;
  return c ? womanExercise(c.id)?.move ?? moveById(c.id) : null;
}
export const entryMove = (e: CatalogExercise): MoveId | null => womanExercise(e.id)?.move ?? moveById(e.id);

const JUMPS = "squat_jump jumpbox jumplong jumpside jumptuck jumpsplit jack rope run sled skate buttkick burpee slam";
const HEAVY = "deadlift deadlift_sumo squat_bar squat_front squat_over squat_box squat_hack clean clean_kb snatch snatch_kb pull_high jerk jerk_kb pushpress thruster getup swing goodmorning goodmorning_sit rdl";
/** For as long as the mark stands, even years after the birth. */
const NOT_WITH = {
  // whatever makes the belly bulge: curling up, both legs in the air, a full plank, hanging, strong turns and back bends
  diastasis: new Set<MoveId>([...NOT_LATER, ...set(`${JUMPS} ${HEAVY} plank_low plank_side pushup pushup_knee pushup_decline pushup_ball pushup_susp dips
    renegade inchworm deadbug toe_tap chop windmill sidebend hang pullup chinup scap row_inverted pullover superman cobra roll_back squat_pistol legpress figure8 ropes tri_body handstand twist_lie`)]),
  leak: set(`${JUMPS} ${HEAVY} legpress situp vup`),
  backPain: set(`${HEAVY} hyper superman cobra situp vup legraise hang_leg twist windmill sidebend rdl_one run jumpbox jumplong toe_touch`),
  scar: set("superman cobra situp vup legraise hang_leg hang_knee rollout crunch twist"),
};
/** Things to know, not to train: the AI doesn't put them into a plan. */
const NOT_A_WORKOUT = set("bed_up baby_lift ankle_pump scar gap_check");

/** Null — no special rules now. */
export function moveCheck(p: Profile | null, today = epochDay()): ((m: MoveId | null, id?: number) => boolean) | null {
  const base = stateCheck(p, today);
  const marks = issuesOf(p, today).map((i) => NOT_WITH[i]);
  if (!marks.length) return base;
  return (m, id) => (base ? base(m, id) : m != null) && !marks.some((x) => x.has(m!)) && !(id && NOT_LATER_IDS.has(id));
}
function stateCheck(p: Profile | null, today: number): ((m: MoveId | null, id?: number) => boolean) | null {
  if (!p) return null;
  if (isPregnant(p, today)) return (m, id) => m != null && PREGNANT.has(m) && !(id && NOT_GENTLE_IDS.has(id));
  if (recovering(p, today)) return weeksSinceBirth(p, today) < 12 
    ? (m, id) => m != null && EARLY.has(m) && !(id && NOT_GENTLE_IDS.has(id))
    : (m, id) => m != null && !NOT_LATER.has(m) && !(id && NOT_LATER_IDS.has(id));
  return null;
}

/** What the AI may choose from: for women with their own exercises, without unsuitable ones. */
export function catalogFor(p: Profile, cat: Catalog, today = epochDay()): (e: CatalogExercise) => boolean {
  const ok = moveCheck(p, today);
  return (e) => (p.sex === "FEMALE" || e.id <= 1000) && !NOT_A_WORKOUT.has(entryMove(e)!) && (!ok || ok(entryMove(e), e.id)) && cat.byId(e.id) != null;
}

/** Whether to warn at this exercise now. */
export const unsuitable = (p: Profile | null, e: PlanExercise, cat: Catalog, today = epochDay()): boolean => {
  const ok = moveCheck(p, today);
  return ok != null && !ok(moveFor(e, cat), e.catalogId);
};

const SUBSTITUTE: Record<Muscle, MoveId[]> = {
  LEGS: ["squat_chair", "clam", "kick_back", "donkey", "calf", "leg_side", "wallsit"], ABS: ["birddog", "plank_side_knee", "pelvic_stand", "breathe_sit"],
  BACK: ["birddog", "cat", "chest_back"], CHEST: ["pushup_wall", "squeeze", "pushup_incline"], SHOULDERS: ["arm_circles", "chest_back"],
  ARMS: ["arm_circles", "pushup_wall"], CARDIO: ["walk", "jack_step"], STRETCH: ["cat", "child", "lateral_stretch", "butterfly"], FULLBODY: ["squat_chair", "birddog", "jack_step"],
};

function safeWorkout(w: PlanWorkout, ok: (m: MoveId | null, id?: number) => boolean, cat: Catalog): PlanWorkout {
  const used = new Set(w.exercises.map((e) => moveFor(e, cat)).filter((m) => m && ok(m)));
  const exercises: PlanExercise[] = [];
  for (const e of w.exercises) {
    if (ok(moveFor(e, cat), e.catalogId)) { exercises.push(e); continue; }
    const m = muscleOf(e, cat);
    const move = [...SUBSTITUTE[m], ...SUBSTITUTE.FULLBODY].find((x) => !used.has(x) && ok(x));
    const s = move && WOMEN.find((x) => x.move === move);
    if (!s) continue; // nothing left to swap in: a shorter workout is better than an unsafe one
    used.add(s.move);
    exercises.push({ ...e, name: s.ru, catalogId: s.id, muscle: s.group, reps: s.reps, weightKg: 0, sets: Math.min(3, e.sets), restSec: Math.max(60, e.restSec), technique: s.how, notes: "Замена на безопасное упражнение" });
  }
  return { ...w, exercises };
}

export function safePhase(phase: PlanPhase, p: Profile, cat: Catalog, today = epochDay()): PlanPhase {
  const ok = moveCheck(p, today);
  return ok ? { ...phase, workouts: phase.workouts.map((w) => safeWorkout(w, ok, cat)).filter((w) => w.exercises.length) } : phase;
}
/** Checks the whole plan and marks whom it was made for. */
export const safePlan = (plan: WorkoutPlan, p: Profile, cat: Catalog, today = epochDay()): WorkoutPlan =>
  ({ ...plan, phases: plan.phases.map((f) => safePhase(f, p, cat, today)), madeFor: planFor(p, today) });

/** A new mark («диастаз» and others): the plan in use is cleaned at once, single edited days too. Null — nothing to change. */
export function cleanedPlan(plan: WorkoutPlan | null, p: Profile, cat: Catalog, today = epochDay()): WorkoutPlan | null {
  const ok = moveCheck(p, today);
  if (!plan || !ok || planUnsafe(p, plan, today)) return null;
  const bad = (l: PlanExercise[]) => l.some((e) => !ok(moveFor(e, cat), e.catalogId));
  const days = Object.entries(plan.dayOverrides ?? {});
  if (!plan.phases.some((f) => f.workouts.some((w) => bad(w.exercises))) && !days.some(([, l]) => bad(l))) return null;
  const clean = (l: PlanExercise[]) => safeWorkout({ exercises: l } as PlanWorkout, ok, cat).exercises;
  return {
    ...plan,
    phases: plan.phases.map((f) => ({ ...f, workouts: f.workouts.map((w) => ({ ...w, exercises: clean(w.exercises) })) })),
    ...(days.length ? { dayOverrides: Object.fromEntries(days.map(([k, l]) => [k, clean(l)])) } : {}),
  };
}
