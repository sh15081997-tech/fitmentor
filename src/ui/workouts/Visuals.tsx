// Drawn pieces of the workouts (ui/exercise/BodyFigure.kt, ExerciseVisuals.kt): a schematic figure with the
// working muscles lit (no photos of people), the Everkinetic line drawings, a progress ring.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { PlanExercise } from "../../model";
import {
  MUSCLE_LABEL, imageUrl, muscleOf, muscleShort, onBack, photoEntry, type Catalog, type CatalogExercise, type Muscle,
} from "../../workouts/catalog";
import { target } from "../../workouts/schedule";
import { MotionFigure } from "../../motion/MotionFigure";
import { WOMAN_ZONES } from "../../options";
import { getState, profileOf } from "../../store";
import { moveFor, unsuitable } from "../../workouts/safety";
import { zoneName, zoneOf } from "../../workouts/zones";
import { Icons } from "../icons";
import { Window } from "../kit";
import { BACK_W, FRONT_W, REGION_W, ZONE_BACK } from "./woman-figure";

// ---------------------------------------------------------------- body figure (a 100 × 220 box per side)

interface Part { group: Muscle | null; d: string; mirrored: boolean }
const part = (group: Muscle | null, d: string, mirrored = true): Part => ({ group, d, mirrored });

const SILHOUETTE: Part[] = [
  part(null, "M50 4.500a9.500 11.500 0 1 0 0 23 9.500 11.500 0 0 0 0-23z", false),
  part(null, "M44 25L56 25C57 33 64 36 72 39C71 52 68 62 66 72C65 82 67 90 69 98L50 107L31 98C33 90 35 82 34 72C32 62 29 52 28 39C36 36 43 33 44 25Z", false),
  part(null, "M71 39C80 40 84 48 84 57C85 67 88 75 89 85C90 94 92 101 92 108C92 115 87 116 86 110C84 101 80 93 78 85C76 75 73 65 72 54Z"),
  part(null, "M69 97C73 112 71 130 68 146C70 160 68 178 64 197L67 206C67 210 57 210 57 206L57.500 196C55 178 54 164 55 148C53 132 51 118 50.800 106Z"),
];
const SIDES = "M71 40C79 40 84 47 83.500 56C79 56 74 52 71 47Z";
const ARM = "M75 58C81 59 84 64 85 72L86 82C81 81 78 75 76 67Z";
const ABS_D = [64, 73, 82].map((y) => `M53.300 ${y}h1.600a2.600 2.600 0 0 1 2.600 2.600v2.400a2.600 2.600 0 0 1-2.600 2.600h-1.600a2.600 2.600 0 0 1-2.600-2.600v-2.400a2.600 2.600 0 0 1 2.600-2.600z`).join("");

const FRONT: Part[] = [
  ...SILHOUETTE,
  part("SHOULDERS", SIDES),
  part("CHEST", "M51 47C56 42 65 42 70 48C70 56 65 61 58 60.500C53 60.500 51 58 51 55Z"),
  part("ABS", ABS_D),
  part("ARMS", ARM),
  part("LEGS", "M53.500 109C60 107 65 105 69 103C71 118 69 131 66 142C62 146 58 144 57 140C54 128 53 118 53.500 109Z"),
  part("LEGS", "M65.500 151C67.500 161 66.500 172 63.500 182C61 178 59.500 162 60.500 152C62 150 64 149.500 65.500 151Z"),
];
const BACK: Part[] = [
  ...SILHOUETTE,
  part("SHOULDERS", SIDES),
  part("BACK", "M50 29C54 35 60 38 66 40C60 46 54 54 50 64C46 54 40 46 34 40C40 38 46 35 50 29Z", false),
  part("BACK", "M52 63C56 54 62 49 70 49C70 60 66 71 60 79C56 83 52 82 52 78Z"),
  part("ARMS", ARM),
  part("LEGS", "M51 99C58 95 66 95 69 99C70 108 66 113 59 113C54 113 51 109 51 105Z"),
  part("LEGS", "M54 117C60 117 66 116 69 113C70 124 68 134 65 142C61 145 58 143 57 139C55 131 54 124 54 117Z"),
  part("LEGS", "M57.500 151C61 148 65.500 149 67 153C68 162 66.500 172 63 180C59.500 173 57 162 57.500 151Z"),
];

/** Women see their own figure and zones. */
export const isWoman = () => profileOf(getState())?.sex === "FEMALE";
export const backSide = (m: string) => (isWoman() ? ZONE_BACK.has(m) : onBack(m as Muscle));

const lit = (g: Muscle | null, on: string[]) => g != null && (on.includes(g) || on.includes("FULLBODY") || (on.includes("CARDIO") && g === "LEGS"));

/** Part of the body to zoom into for one group: x, y, w, h in the 100 × 220 box. */
const REGION: Partial<Record<Muscle, [number, number, number, number]>> = {
  CHEST: [22, 28, 56, 42], ABS: [26, 48, 48, 56], SHOULDERS: [12, 24, 76, 44], ARMS: [8, 36, 84, 82], BACK: [18, 26, 64, 64], LEGS: [20, 90, 60, 112],
};

function Side({ back, on, dx = 0 }: { back: boolean; on: string[]; dx?: number }) {
  if (isWoman()) {
    const all = on.includes("FULLBODY"), legs = on.includes("CARDIO");
    return (
      <g transform={dx ? `translate(${dx} 0)` : undefined}>
        {(back ? BACK_W : FRONT_W).map((q) => {
          const fill = q.hair ? "var(--body-hair)" : !q.tags.length ? "var(--body)" : all || (legs && q.tags.includes("LEGS")) || q.tags.some((t) => on.includes(t)) ? "var(--accent)" : "var(--body-muscle)";
          return (
            <>
              <path d={q.d} fill={fill} />
              {q.mirrored && <path d={q.d} fill={fill} transform="translate(100 0) scale(-1 1)" />}
            </>
          );
        })}
      </g>
    );
  }
  const parts = back ? BACK : FRONT;
  return (
    <g transform={dx ? `translate(${dx} 0)` : undefined}>
      {parts.map((p) => {
        const fill = lit(p.group, on) ? "var(--accent)" : p.group ? "var(--body-muscle)" : "var(--body)";
        return (
          <>
            <path d={p.d} fill={fill} />
            {p.mirrored && <path d={p.d} fill={fill} transform="translate(100 0) scale(-1 1)" />}
          </>
        );
      })}
    </g>
  );
}

/**
 * Front and back side by side, the [muscles] lit with the accent colour. [focus] zooms into one group
 * (one side) for a tile of the given width/height ratio.
 */
export function BodyFigure({ muscles, front = true, back = true, focus, aspect = 1, class: cls, style }: {
  muscles: string[]; front?: boolean; back?: boolean; focus?: string; aspect?: number; class?: string; style?: Record<string, string | number>;
}) {
  const r = focus ? (isWoman() ? REGION_W[focus] : REGION[focus as Muscle]) : undefined;
  if (focus && r) {
    // One side, scaled so the group's region fills the tile.
    const k = Math.min(aspect / r[2], 1 / r[3]) * 0.92;
    const w = aspect / k, h = 1 / k;
    const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
    return (
      <svg class={cls} style={style} viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`} aria-hidden="true">
        <Side back={backSide(focus)} on={muscles} />
      </svg>
    );
  }
  const sides = [front ? false : null, back ? true : null].filter((v) => v != null) as boolean[];
  return (
    <svg class={cls} style={style} viewBox={`0 0 ${100 * sides.length} 220`} aria-hidden="true">
      {sides.map((s, i) => <Side back={s} on={muscles} dx={i * 100} />)}
    </svg>
  );
}

/** Square tile with one side of the figure — for «Целевые мышцы» and exercises without a drawing. */
export function MuscleTile({ group, size }: { group: string; size: number }) {
  return (
    <span class="mtile" style={{ width: size, height: size }}>
      <BodyFigure muscles={[group]} front={!backSide(group)} back={backSide(group)} focus={group} />
    </span>
  );
}

const FOCUS_GROUPS: Muscle[] = ["FULLBODY", "SHOULDERS", "ABS", "ARMS", "CHEST", "BACK", "LEGS"];

/** «Целевые мышцы»: tiles with the figure, several can be chosen. */
export function FocusMusclesGrid({ selected, onChange }: { selected: string[]; onChange: (v: string[]) => void }) {
  return (
    <div class="focus-grid">
      {(isWoman() ? WOMAN_ZONES.map((z) => z.id) : FOCUS_GROUPS).map((g) => {
        const on = selected.includes(g);
        return (
          <button class={`focus-tile${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? selected.filter((x) => x !== g) : [...selected, g])}>
            <BodyFigure muscles={[g]} front={!backSide(g)} back={backSide(g)} focus={g === "FULLBODY" ? undefined : g} aspect={1 / 0.9} />
            <span>{isWoman() ? zoneName(g) : muscleShort(g as Muscle)}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- exercise drawings

/**
 * Exercise drawings: start and end frames cross-fade like a slow animation. The Everkinetic line drawings
 * are alpha masks, painted with the text colour, so they suit both themes.
 */
export function ExercisePhoto({ entry, animate = true, class: cls, style }: {
  entry: CatalogExercise; animate?: boolean; class?: string; style?: Record<string, string | number>;
}) {
  const frames = entry.images ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!animate || frames.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % frames.length), 1500);
    return () => clearInterval(t);
  }, [entry.id, animate]);
  return (
    <span class={`ephoto ${cls ?? ""}`} style={style} role="img" aria-label={entry.ru || entry.en}>
      {frames.map((f, j) => {
        const url = `url("${imageUrl(f)}")`;
        return <i class={j === i ? "on" : ""} style={{ WebkitMaskImage: url, maskImage: url }} />;
      })}
    </span>
  );
}

/** Square tile for a plan exercise: the drawing, or the muscle figure when there is none. */
export function PlanExerciseVisual({ e, cat, size, animate = false }: { e: PlanExercise; cat: Catalog; size: number; animate?: boolean }) {
  const move = moveFor(e, cat);
  if (move) return <span class="mtile motion-tile" style={{ width: size, height: size }}><MotionFigure move={move} woman={isWoman()} animate={animate} /></span>;
  const entry = photoEntry(e, cat);
  if (entry) return <ExercisePhoto entry={entry} animate={animate} style={{ width: size, height: size, borderRadius: size * 0.2 }} />;
  return <MuscleTile group={muscleOf(e, cat)} size={size} />;
}

/** Full window: drawing (or the figure), name, muscle, «3 × 12 · отдых 1:00», technique, tip. */
export function ExerciseViewer({ e, cat, onClose }: { e: PlanExercise; cat: Catalog; onClose: () => void }) {
  const entry = photoEntry(e, cat);
  const m = muscleOf(e, cat);
  const move = moveFor(e, cat);
  const zone = isWoman() ? zoneOf(e, cat) : null;
  const bad = unsuitable(profileOf(getState()), e, cat);
  return (
    <Window title={e.name} onClose={onClose}>
      {move ? <div class="viewer-motion"><MotionFigure move={move} woman={isWoman()} animate aspect={1.45} label={`Как выполнять: ${e.name}`} /></div>
        : entry ? <ExercisePhoto entry={entry} class="viewer-photo" /> : <BodyFigure muscles={[m]} class="viewer-figure" />}
      <div class="accent-label">{zone && zone !== "FULLBODY" ? zoneName(zone) : MUSCLE_LABEL[m]}</div>
      {bad && <div class="check warn"><Icons.Info />Сейчас это упражнение вам не подходит. Замените его другим.</div>}
      <div class="panel">
        <b>{target(e)}</b>
        {e.technique && <p class="body-text">{e.technique}</p>}
        {e.notes && <p class="body-text">Совет: {e.notes}</p>}
      </div>
      {move && <p class="small muted center">Цветом выделены мышцы, которые работают. Рисунок показывает движение, глубину и вес подбирайте по самочувствию.</p>}
      {entry && move && <ExercisePhoto entry={entry} class="viewer-photo" />}
      {entry && <p class="small muted center">{move ? "Подробный рисунок" : "Рисунок"}: Everkinetic, лицензия CC BY-SA 4.0</p>}
    </Window>
  );
}

// ---------------------------------------------------------------- ring

/** Round progress ring with content in the middle. */
export function ProgressRing({ progress, color = "var(--accent)", size, stroke, children }: {
  progress: number; color?: string; size: number; stroke: number; children?: ComponentChildren;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const k = Math.min(1, Math.max(0, progress));
  return (
    <span class="pring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" stroke-width={stroke} />
        {k > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} stroke-width={stroke} stroke-linecap="round"
            stroke-dasharray={`${c * k} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray 0.25s linear" }} />
        )}
      </svg>
      <span class="pring-in">{children}</span>
    </span>
  );
}
