// A small drawn person made of bones. A pose says where the hips are, how the body leans and where hands and feet go;
// elbows and knees are worked out. Units are about centimetres, the floor is y = 0, up is positive.
// Side view: the person looks to the right; lying on the back — the head is on the left; face down — on the right.
// Angles are directions on the screen: 0 right, 90 up, 180 left, −90 down.

export type P2 = [number, number];
/** Where a limb goes: to a point (the joint is found), by two angles, relative to its root, or with the joint given. */
export type Limb =
  | { k: "to"; x: number; y: number; bend?: number }
  | { k: "rel"; x: number; y: number; bend?: number }
  | { k: "an"; a: number; b: number }
  | { k: "pt"; jx: number; jy: number; x: number; y: number };

export const to = (x: number, y: number, bend?: number): Limb => ({ k: "to", x, y, bend });
export const rel = (x: number, y: number, bend?: number): Limb => ({ k: "rel", x, y, bend });
export const an = (a: number, b: number): Limb => ({ k: "an", a, b });
export const pt = (jx: number, jy: number, x: number, y: number): Limb => ({ k: "pt", jx, jy, x, y });

export interface Pose {
  hip: P2;
  /** Direction from the hips to the shoulders. */
  t: number;
  /** Length of the body when it is seen foreshortened. */
  tl?: number;
  /** Direction of the head; as the body by default. */
  h?: number;
  /** Bend of the back: how far the waist moves to the front (+) or to the back (−). */
  c?: number;
  /** Shoulders lifted towards the ears. */
  sh?: number;
  a?: Limb; a2?: Limb; l: Limb; l2?: Limb;
  /** Directions of the feet (side view). */
  f?: number; f2?: number;
  /** Turn of the hand in the wrist. */
  wr?: number;
}

export type Zone = "chest" | "back" | "abs" | "glutes" | "thigh" | "ham" | "inner" | "calf" | "shoulder" | "biceps" | "triceps" | "forearm" | "neck" | "floor";

/** Things around: fixed ones by coordinates, moving ones tied to a part of the body. */
export type Prop =
  | { k: "bench"; x1: number; y1: number; x2: number; y2: number }
  | { k: "box"; x: number; y: number; w: number; h: number }
  | { k: "wall"; x: number }
  | { k: "mat"; x1: number; x2: number }
  | { k: "hang"; x: number; y: number }
  | { k: "ball"; x: number; y: number; r: number; on?: Anchor }
  | { k: "roller"; x: number; y: number }
  | { k: "bar"; on?: Anchor; dx?: number; dy?: number }
  | { k: "db" } | { k: "kb" }
  | { k: "cable"; x: number; y: number; on?: Anchor }
  | { k: "band"; x: number; y: number; on?: Anchor }
  /** A band around both knees; a band between the hands; a sled in front. */
  | { k: "loop" } | { k: "pull" } | { k: "sled" }
  | { k: "plate"; on: Anchor; w?: number }
  | { k: "line"; pts: P2[]; w?: number };
export type Anchor = "hand" | "hand2" | "foot" | "foot2" | "knee" | "hip" | "shoulder" | "hands" | "feet";

export interface Motion {
  view?: "front";
  poses: Pose[];
  props?: Prop[];
  hi: Zone[];
  /** Seconds for one way. */
  sec?: number;
  /** The work is inside: the muscle lights up as it tightens. */
  glow?: boolean;
  /** Goes round (run, bike) instead of there and back. */
  loop?: boolean;
}

export const L = { shin: 42, thigh: 42, torso: 48, upper: 28, fore: 26, head: 18, hand: 6 };
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const add = (p: P2, d: number, len: number): P2 => [p[0] + len * Math.cos(rad(d)), p[1] + len * Math.sin(rad(d))];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixP = (a: P2, b: P2, k: number): P2 => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
export const dirOf = (a: P2, b: P2) => deg(Math.atan2(b[1] - a[1], b[0] - a[0]));

/** Two bones from [root] to the target: the joint on the left (+1) or on the right (−1) of the way there. */
export function reach(root: P2, target: P2, l1: number, l2: number, bend: number): [P2, P2] {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  const full = Math.hypot(dx, dy) || 0.001;
  const d = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, full));
  const end: P2 = [root[0] + (dx / full) * d, root[1] + (dy / full) * d];
  const a = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  return [add(root, deg(Math.atan2(dy, dx) + bend * a), l1), end];
}

export interface Solved {
  hip: P2; waist: P2; chest: P2; neck: P2; head: P2;
  /** [near/right, far/left] */
  shoulders: [P2, P2]; elbows: [P2, P2]; hands: [P2, P2]; palms: [P2, P2];
  hips: [P2, P2]; knees: [P2, P2]; ankles: [P2, P2]; toes: [P2, P2];
  front: number;
}

const FAR: P2 = [4, 2.5];

function limb(l: Limb, root: P2, l1: number, l2: number, bend: number): [P2, P2] {
  switch (l.k) {
    case "to": return reach(root, [l.x, l.y], l1, l2, l.bend ?? bend);
    case "rel": return reach(root, [root[0] + l.x, root[1] + l.y], l1, l2, l.bend ?? bend);
    case "an": { const j = add(root, l.a, l1); return [j, add(j, l.b, l2)]; }
    case "pt": return [[l.jx, l.jy], [l.x, l.y]];
  }
}
/** The other side of a front view is the mirror image. */
function mirror(l: Limb, cx: number): Limb {
  switch (l.k) {
    case "to": return { ...l, x: 2 * cx - l.x, bend: l.bend == null ? undefined : -l.bend };
    case "rel": return { ...l, x: -l.x, bend: l.bend == null ? undefined : -l.bend };
    case "an": return an(180 - l.a, 180 - l.b);
    case "pt": return pt(2 * cx - l.jx, l.jy, 2 * cx - l.x, l.y);
  }
}

const HANG = an(-88, -80);

export function solve(p: Pose, frontView: boolean): Solved {
  const front = p.t - 90;
  const tl = p.tl ?? L.torso;
  const chest = add(p.hip, p.t, tl);
  const c = p.c ?? 0;
  const waist = add(mixP(p.hip, chest, 0.42), front, c);
  const hd = p.h ?? p.t;
  const neck = add(chest, hd, 7);
  const head = add(chest, hd, L.head);
  const sh = p.sh ?? 0;
  if (!frontView) {
    const root = add(chest, p.t, sh - 3);
    const far = (q: P2): P2 => [q[0] + FAR[0], q[1] + FAR[1]];
    const a = p.a ?? HANG, a2 = p.a2 ?? a, l2 = p.l2 ?? p.l;
    const [e1, h1] = limb(a, root, L.upper, L.fore, -1);
    const [e2, h2] = limb(a2, root, L.upper, L.fore, -1);
    const [k1, n1] = limb(p.l, p.hip, L.thigh, L.shin, 1);
    const [k2, n2] = limb(l2, p.hip, L.thigh, L.shin, 1);
    const foot = (k: P2, n: P2, f?: number) => add(n, f ?? (n[1] <= 10 ? 0 : dirOf(k, n) + 80), 17);
    const wr = p.wr ?? 0;
    return {
      hip: p.hip, waist, chest, neck, head, front,
      shoulders: [root, far(root)], elbows: [e1, far(e2)], hands: [h1, far(h2)],
      palms: [add(h1, dirOf(e1, h1) + wr, L.hand), far(add(h2, dirOf(e2, h2) + wr, L.hand))],
      hips: [p.hip, far(p.hip)], knees: [k1, far(k2)], ankles: [n1, far(n2)],
      toes: [foot(k1, n1, p.f), far(foot(k2, n2, p.f2 ?? (p.l2 ? undefined : p.f)))],
    };
  }
  // Front view: the right side of the screen first; the other side mirrors it unless given.
  const top = add(chest, p.t, sh - 3);
  const s1 = add(top, front, 15), s2 = add(top, front, -15);
  const p1 = add(p.hip, front, 7), p2 = add(p.hip, front, -7);
  const a = p.a ?? an(-80, -86), a2 = p.a2 ?? mirror(a, p.hip[0]);
  const l2 = p.l2 ?? mirror(p.l, p.hip[0]);
  const [e1, h1] = limb(a, s1, L.upper, L.fore, 1);
  const [e2, h2] = limb(a2, s2, L.upper, L.fore, -1);
  const [k1, n1] = limb(p.l, p1, L.thigh, L.shin, 1);
  const [k2, n2] = limb(l2, p2, L.thigh, L.shin, -1);
  const wr = p.wr ?? 0;
  const toe = (k: P2, n: P2, f?: number) => add(n, f ?? dirOf(k, n), 7);
  return {
    hip: p.hip, waist, chest, neck, head, front,
    shoulders: [s1, s2], elbows: [e1, e2], hands: [h1, h2],
    palms: [add(h1, dirOf(e1, h1) + wr, L.hand), add(h2, dirOf(e2, h2) - wr, L.hand)],
    hips: [p1, p2], knees: [k1, k2], ankles: [n1, n2], toes: [toe(k1, n1, p.f), toe(k2, n2, p.f2)],
  };
}

function mixLimb(a: Limb | undefined, b: Limb | undefined, k: number): Limb | undefined {
  if (!a || !b) return k < 0.5 ? a ?? b : b ?? a;
  if (a.k === "an" && b.k === "an") return an(mix(a.a, b.a, k), mix(a.b, b.b, k));
  if (a.k === "pt" && b.k === "pt") return pt(mix(a.jx, b.jx, k), mix(a.jy, b.jy, k), mix(a.x, b.x, k), mix(a.y, b.y, k));
  if ((a.k === "to" && b.k === "to") || (a.k === "rel" && b.k === "rel")) return { ...a, x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), bend: k < 0.5 ? a.bend : b.bend } as Limb;
  return undefined;
}

const num = (a: number | undefined, b: number | undefined, k: number, def: number) => (a == null && b == null ? undefined : mix(a ?? def, b ?? def, k));

/** Between two poses. Limbs described in different ways meet as solved joints. */
export function between(a: Pose, b: Pose, k: number, fv: boolean): Solved {
  const kinds = (["a", "a2", "l", "l2"] as const).every((n) => (a[n]?.k ?? "") === (b[n]?.k ?? ""));
  if (kinds) {
    const hd = num(a.h, b.h, k, 0);
    const pose: Pose = {
      hip: mixP(a.hip, b.hip, k), t: mix(a.t, b.t, k), tl: num(a.tl, b.tl, k, L.torso), c: num(a.c, b.c, k, 0), sh: num(a.sh, b.sh, k, 0),
      h: a.h == null && b.h == null ? undefined : a.h != null && b.h != null ? hd : mix(a.h ?? a.t, b.h ?? b.t, k),
      a: mixLimb(a.a, b.a, k), a2: mixLimb(a.a2, b.a2, k), l: mixLimb(a.l, b.l, k)!, l2: mixLimb(a.l2, b.l2, k),
      wr: num(a.wr, b.wr, k, 0),
    };
    const s = solve(pose, fv);
    const sa = solve(a, fv), sb = solve(b, fv);
    // The feet turn smoothly even when one pose has them on the floor and the other in the air.
    for (const i of [0, 1] as const) {
      const da = dirOf(sa.ankles[i], sa.toes[i]);
      let db = dirOf(sb.ankles[i], sb.toes[i]);
      while (db - da > 180) db -= 360;
      while (db - da < -180) db += 360;
      s.toes[i] = add(s.ankles[i], mix(da, db, k), fv ? 7 : 17);
    }
    return s;
  }
  const x = solve(a, fv), y = solve(b, fv);
  const pair = (n: "shoulders" | "elbows" | "hands" | "palms" | "hips" | "knees" | "ankles" | "toes"): [P2, P2] => [mixP(x[n][0], y[n][0], k), mixP(x[n][1], y[n][1], k)];
  return {
    hip: mixP(x.hip, y.hip, k), waist: mixP(x.waist, y.waist, k), chest: mixP(x.chest, y.chest, k), neck: mixP(x.neck, y.neck, k), head: mixP(x.head, y.head, k),
    front: mix(x.front, y.front, k), shoulders: pair("shoulders"), elbows: pair("elbows"), hands: pair("hands"), palms: pair("palms"),
    hips: pair("hips"), knees: pair("knees"), ankles: pair("ankles"), toes: pair("toes"),
  };
}

/** The figure at the moment [phase] (0…1 of the whole cycle). */
export function frame(m: Motion, phase: number): Solved {
  const n = m.poses.length, fv = m.view === "front";
  if (n === 1) return solve(m.poses[0], fv);
  const ease = (k: number) => (1 - Math.cos(Math.PI * k)) / 2;
  if (m.loop) {
    const v = (phase % 1) * n, i = Math.floor(v);
    return between(m.poses[i % n], m.poses[(i + 1) % n], v - i, fv);
  }
  // There, a short stop, back, a short stop.
  const p = phase % 1;
  const k = p < 0.42 ? p / 0.42 : p < 0.52 ? 1 : p < 0.94 ? 1 - (p - 0.52) / 0.42 : 0;
  const v = k * (n - 1), i = Math.min(n - 2, Math.floor(v));
  return between(m.poses[i], m.poses[i + 1], ease(v - i), fv);
}

export const cycleSec = (m: Motion) => (m.loop ? (m.sec ?? 1.2) : (m.sec ?? 1.3) * 2 / 0.84);

/** Outline of two circles joined by straight lines: a limb thicker at one end. */
export function capsule(a: P2, ra: number, b: P2, rb: number): string {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = (v: number) => v.toFixed(1);
  if (d < 0.5 || d <= Math.abs(ra - rb)) {
    const [c, r] = ra > rb ? [a, ra] : [b, rb];
    return `M${n(c[0] - r)} ${n(-c[1])}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;
  }
  const base = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const off = Math.acos((ra - rb) / d);
  const at = (c: P2, r: number, t: number): P2 => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
  const p1 = at(a, ra, base + off), p2 = at(b, rb, base + off), p3 = at(b, rb, base - off), p4 = at(a, ra, base - off);
  const xy = (p: P2) => `${n(p[0])} ${n(-p[1])}`;
  return `M${xy(p1)}L${xy(p2)}A${n(rb)} ${n(rb)} 0 ${off > Math.PI / 2 ? 1 : 0} 1 ${xy(p3)}L${xy(p4)}A${n(ra)} ${n(ra)} 0 ${off < Math.PI / 2 ? 1 : 0} 1 ${xy(p1)}z`;
}

/** What the picture must hold: every pose and thing, so the figure never leaves the frame. */
export function bounds(m: Motion): [number, number, number, number] {
  let x0 = 1e9, y0 = 0, x1 = -1e9, y1 = -1e9;
  const take = (p: P2, r: number) => { x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r); };
  const bar = m.props?.some((p) => p.k === "bar");
  for (let i = 0; i <= 12; i++) {
    const s = frame(m, m.loop ? i / 12 : (i / 12) * 0.5);
    take(s.head, 11); take(s.hip, 11); take(s.chest, 11);
    for (const j of [0, 1] as const) { take(s.palms[j], bar ? (m.view ? 24 : 14) : 7); take(s.elbows[j], 5); take(s.knees[j], 7); take(s.ankles[j], 5); take(s.toes[j], 3); }
  }
  for (const p of m.props ?? []) {
    if (p.k === "bench") { take([p.x1, p.y1], 5); take([p.x2, p.y2], 5); }
    if (p.k === "box") { take([p.x, p.y], 1); take([p.x + p.w, p.y + p.h], 1); }
    if (p.k === "cable" || p.k === "band" || p.k === "hang") take([p.x, p.y], 5);
    if (p.k === "ball" && !p.on) take([p.x, p.y], p.r);
    if (p.k === "wall") { x0 = Math.min(x0, p.x - 4); x1 = Math.max(x1, p.x + 4); }
    if (p.k === "line") p.pts.forEach((q) => take(q, 3));
  }
  y0 = Math.min(y0, 0) - 3;
  return [x0 - 4, y0, x1 + 4, y1 + 4];
}
