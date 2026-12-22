// Turns a solved pose into flat shapes: the figure, the lit muscles and the things around it.
import { capsule, dirOf, type Anchor, type Motion, type P2, type Prop, type Solved, type Zone } from "./rig";

/** far/body/hair — the figure, hi — working muscles, thing — equipment, soft — mats and pads, line — cables and bands. */
export type Tone = "far" | "body" | "hair" | "hi" | "hi-far" | "thing" | "soft" | "line" | "edge";
export interface Shape { d: string; tone: Tone; /** Drawn as a line of this width. */ w?: number }

const rad = (d: number) => (d * Math.PI) / 180;
const off = (p: P2, d: number, r: number): P2 => [p[0] + r * Math.cos(rad(d)), p[1] + r * Math.sin(rad(d))];
const mix = (a: P2, b: P2, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const n = (v: number) => v.toFixed(1);
const dot = (p: P2, r: number) => capsule(p, r, p, r);
const poly = (...pts: P2[]) => `M${pts.map((p) => `${n(p[0])} ${n(-p[1])}`).join("L")}`;

function anchor(s: Solved, a: Anchor): P2 {
  switch (a) {
    case "hand": return s.palms[0];
    case "hand2": return s.palms[1];
    case "hands": return mix(s.palms[0], s.palms[1], 0.5);
    case "foot": return s.ankles[0];
    case "foot2": return s.ankles[1];
    case "feet": return mix(s.ankles[0], s.ankles[1], 0.5);
    case "knee": return s.knees[0];
    case "hip": return s.hip;
    case "shoulder": return s.shoulders[0];
  }
}

function thing(p: Prop, s: Solved, fv: boolean): { back: Shape[]; front: Shape[] } {
  const back: Shape[] = [], front: Shape[] = [];
  const line = (w: number, tone: Tone, ...pts: P2[]): Shape => ({ d: poly(...pts), tone, w });
  switch (p.k) {
    case "bench": {
      back.push(line(7, "soft", [p.x1, p.y1 - 1], [p.x2, p.y2 - 1]));
      const slope = Math.abs(p.y1 - p.y2) > 6;
      const low = Math.min(p.y1, p.y2) - 4;
      if (slope) back.push(line(3.5, "thing", mix([p.x1, p.y1 - 5], [p.x2, p.y2 - 5], 0.15), [mix([p.x1, 0], [p.x2, 0], 0.15)[0], 0]), line(3.5, "thing", mix([p.x1, p.y1 - 5], [p.x2, p.y2 - 5], 0.7), [mix([p.x1, 0], [p.x2, 0], 0.7)[0], 0]));
      else back.push(line(3.5, "thing", [p.x1 + 8, low], [p.x1 + 8, 0]), line(3.5, "thing", [p.x2 - 8, low], [p.x2 - 8, 0]));
      break;
    }
    case "box": back.push({ d: `M${n(p.x)} ${n(-p.y)}V${n(-(p.y + p.h))}H${n(p.x + p.w)}V${n(-p.y)}z`, tone: "soft" }); break;
    case "wall": back.push(line(4, "soft", [p.x, 0], [p.x, 176])); break;
    case "mat": back.push(line(3.5, "soft", [p.x1, 0], [p.x2, 0])); break;
    case "hang": back.push({ d: dot([p.x, p.y], 3.5), tone: "thing" }); break;
    case "ball": { const c = p.on ? anchor(s, p.on) : [0, 0]; back.push({ d: dot([p.x + c[0], p.y + c[1]], p.r), tone: "soft" }); break; }
    case "roller": back.push({ d: dot([p.x, Math.max(8, p.y)], 8), tone: "thing" }); break;
    case "bar": {
      if (fv) {
        const c = anchor(s, "hands");
        const half = Math.max(Math.abs(s.palms[0][0] - c[0]) + 20, 40);
        const a: P2 = [c[0] - half, c[1]], b: P2 = [c[0] + half, c[1]];
        front.push(line(3, "thing", a, b));
        if (p.on !== "hands") front.push(line(5, "thing", [a[0] + 5, a[1] - 13], [a[0] + 5, a[1] + 13]), line(5, "thing", [b[0] - 5, b[1] - 13], [b[0] - 5, b[1] + 13]));
      } else {
        const c = anchor(s, p.on ?? "hand");
        const at: P2 = [c[0] + (p.dx ?? 0), c[1] + (p.dy ?? 0)];
        back.push({ d: dot(at, 12), tone: "thing" });
        front.push({ d: dot(at, 2.6), tone: "soft" });
      }
      break;
    }
    case "db":
      for (const i of [1, 0] as const) {
        const c = s.palms[i];
        const out = i ? back : front;
        const across = fv && Math.abs(s.palms[i][1] - s.elbows[i][1]) > Math.abs(s.palms[i][0] - s.elbows[i][0]) ? 0 : fv ? 90 : 0;
        const a = off(c, across, 7), b = off(c, across, -7);
        out.push(line(2.6, "thing", a, b), line(5, "thing", off(a, across + 90, 3), off(a, across + 90, -3)), line(5, "thing", off(b, across + 90, 3), off(b, across + 90, -3)));
      }
      break;
    case "kb": {
      const near = Math.hypot(s.palms[0][0] - s.palms[1][0], s.palms[0][1] - s.palms[1][1]) < 14;
      for (const c of near ? [mix(s.palms[0], s.palms[1], 0.5)] : [s.palms[0]]) {
        const d = dirOf(s.elbows[0], s.palms[0]);
        const c2 = fv ? off(c, -90, 9) : off(c, d, 9);
        front.push({ d: dot(c2, 7.5), tone: "thing" }, { d: `M${n(c2[0] - 4)} ${n(-c2[1])}L${n(c[0] - 3)} ${n(-c[1] - 1)}H${n(c[0] + 3)}L${n(c2[0] + 4)} ${n(-c2[1])}`, tone: "thing", w: 2.4 });
      }
      break;
    }
    case "cable": case "band": {
      const tone: Tone = "line";
      const w = p.k === "band" ? 2.6 : 1.6;
      if (p.k === "cable") back.push({ d: dot([p.x, p.y], 4), tone: "thing" });
      if (p.on) back.push(line(w, tone, [p.x, p.y], anchor(s, p.on)));
      else {
        back.push(line(w, tone, [fv ? -p.x : p.x, p.y], s.palms[1]));
        front.push(line(w, tone, [p.x, p.y], s.palms[0]));
        if (fv && p.k === "cable") back.push({ d: dot([-p.x, p.y], 4), tone: "thing" });
      }
      break;
    }
    case "pull": front.push(line(2.6, "line", s.palms[0], s.palms[1])); break;
    case "sled": { const c = s.palms[0]; back.push({ d: `M${n(c[0] + 2)} 0V${n(-c[1] - 8)}H${n(c[0] + 10)}V-14H${n(c[0] + 52)}V0z`, tone: "thing" }); break; }
    case "loop": front.push(line(3.4, "line", mix(s.hips[0], s.knees[0], 0.86), mix(s.hips[1], s.knees[1], 0.86))); break;
    case "plate": {
      const c = anchor(s, p.on);
      const w = p.w ?? 20;
      if (p.on === "foot") {
        const f = dirOf(s.ankles[0], s.toes[0]);
        const heel = off(s.ankles[0], f - 90, 5);
        back.push(line(5, "thing", off(heel, f, 24), off(heel, f, -12)));
      } else front.push({ d: dot(c, w / 2.4), tone: "thing" });
      break;
    }
    case "line": back.push(line(p.w ?? 4, "thing", ...p.pts)); break;
  }
  return { back, front };
}

function lit(z: Zone, s: Solved, fv: boolean): Shape[] {
  const out: Shape[] = [];
  const up = dirOf(s.waist, s.chest), low = dirOf(s.hip, s.waist);
  const sides = [1, 0] as const;
  const on = (i: 0 | 1, d: string) => out.push({ d, tone: i && !fv ? "hi-far" : "hi" });
  /** A muscle along a bone: from [a] to [b] of its length, shifted towards the front (+) or the back (−) of the limb. */
  const along = (i: 0 | 1, p: P2, q: P2, a: number, b: number, ra: number, rb: number, shift: number) => {
    const d = dirOf(p, q) + (fv && i ? -90 : 90);
    on(i, capsule(off(mix(p, q, a), d, shift), ra, off(mix(p, q, b), d, shift), rb));
  };
  switch (z) {
    case "chest":
      if (fv) for (const i of sides) { const c = off(mix(s.chest, s.shoulders[i], 0.48), up + 180, 11); on(i, capsule(off(c, up + (i ? 90 : -90), 4), 3.6, off(c, up + (i ? 90 : -90), -5), 4)); }
      else { const f = up - 90; out.push({ d: capsule(off(off(s.chest, up, -8), f, 5), 4.6, off(off(s.chest, up, -17), f, 5), 4.4), tone: "hi" }); }
      break;
    case "back":
      if (fv) for (const i of sides) out.push({ d: capsule(off(off(s.chest, up, -9), up + (i ? 90 : -90), 8.5), 5, off(s.waist, up + (i ? 90 : -90), 5), 3), tone: "hi" });
      else out.push({ d: capsule(off(off(s.chest, up, -5), up + 90, 5.5), 4.4, off(s.waist, up + 90, 4.5), 3.6), tone: "hi" });
      break;
    case "abs":
      if (fv) out.push({ d: capsule(off(s.hip, low, 6), 4.6, off(s.chest, up, -21), 5.4), tone: "hi" });
      else out.push({ d: capsule(off(off(s.hip, low, 5), low - 90, 4.6), 3.6, off(off(s.chest, up, -21), up - 90, 4.4), 3.8), tone: "hi" });
      break;
    case "glutes":
      if (fv) for (const i of sides) { const a = off(s.hips[i], low + (i ? 90 : -90), 5); on(i, capsule(off(a, low, 3), 3.6, off(a, low, -8), 4.2)); }
      else out.push({ d: dot(off(off(s.hip, low + 90, 4.5), low, -1.5), 7.4), tone: "hi" });
      break;
    case "floor": out.push({ d: dot(off(s.hip, low, -3), 5), tone: "hi" }); break;
    case "thigh": for (const i of sides) along(i, s.hips[i], s.knees[i], 0.24, 0.8, 4.6, 3.4, 2.4); break;
    case "ham": for (const i of sides) along(i, s.hips[i], s.knees[i], 0.26, 0.82, 4.4, 3.2, fv ? 0 : -2.6); break;
    case "inner": for (const i of sides) along(i, s.hips[i], s.knees[i], 0.14, 0.74, 4.2, 2.8, fv ? -3 : 0); break;
    case "calf": for (const i of sides) along(i, s.knees[i], s.ankles[i], 0.16, 0.56, 3.8, 2.6, fv ? 0 : -1.8); break;
    case "shoulder": for (const i of sides) on(i, dot(off(s.shoulders[i], up, -0.5), fv ? 6.4 : 6.6)); break;
    case "biceps": for (const i of sides) along(i, s.shoulders[i], s.elbows[i], 0.34, 0.8, 3.4, 2.8, fv ? 0 : 1.2); break;
    case "triceps": for (const i of sides) along(i, s.shoulders[i], s.elbows[i], 0.28, 0.8, 3.4, 2.6, fv ? 0 : -1.4); break;
    case "forearm": for (const i of sides) along(i, s.elbows[i], s.hands[i], 0.1, 0.7, 3.4, 2.4, 0); break;
    case "neck": out.push({ d: capsule(s.neck, 4, off(s.chest, up, -1), 6), tone: "hi" }); break;
  }
  return out;
}

export function shapes(m: Motion, s: Solved, woman: boolean): Shape[] {
  const fv = m.view === "front";
  const things = (m.props ?? []).map((p) => thing(p, s, fv));
  const out: Shape[] = things.flatMap((t) => t.back);
  // A darker edge keeps an arm or a leg readable in front of the body.
  const edge = (parts: Shape[]): Shape[] => [...parts.map((p) => ({ d: p.d, tone: "edge" as const, w: 1.8 })), ...parts];
  const arm = (i: 0 | 1, tone: Tone): Shape[] => {
    const k = woman ? 0.88 : 1;
    return [
      { d: capsule(s.shoulders[i], 5.8 * k, s.elbows[i], 4.2 * k), tone }, { d: capsule(s.elbows[i], 4.2 * k, s.hands[i], 3 * k), tone },
      { d: capsule(s.hands[i], 3 * k, s.palms[i], 3.4 * k), tone },
    ];
  };
  const leg = (i: 0 | 1, tone: Tone): Shape[] => [
    { d: capsule(s.hips[i], fv ? 8.4 : 9, s.knees[i], 5.6), tone }, { d: capsule(s.knees[i], 5.6, s.ankles[i], 3.5), tone },
    { d: capsule(s.ankles[i], 3.6, s.toes[i], 2.6), tone },
  ];
  const up = dirOf(s.waist, s.chest);
  const hd = dirOf(s.neck, s.head);
  const hi = m.hi.flatMap((z) => lit(z, s, fv));
  if (fv) {
    const w = woman ? 9.4 : 11.4;
    out.push(...leg(1, "body"), ...leg(0, "body"));
    out.push(
      { d: capsule(s.hips[1], woman ? 9.6 : 8.6, s.hips[0], woman ? 9.6 : 8.6), tone: "body" },
      { d: capsule(s.hip, woman ? 14 : 13.4, s.waist, w), tone: "body" },
      { d: capsule(s.waist, w, off(s.chest, up, -12), woman ? 13.6 : 16), tone: "body" },
      { d: capsule(s.shoulders[1], woman ? 5 : 6, s.shoulders[0], woman ? 5 : 6), tone: "body" },
      ...edge(arm(1, "body")), ...edge(arm(0, "body")),
    );
  } else {
    out.push(...arm(1, "far"), ...leg(1, "far"), ...hi.filter((h) => h.tone === "hi-far"));
    out.push({ d: capsule(s.hip, woman ? 11 : 10.2, s.waist, woman ? 7.6 : 8.8), tone: "body" },
      { d: capsule(s.waist, woman ? 7.6 : 8.8, off(s.chest, up, -9), woman ? 9.4 : 10.4), tone: "body" },
      { d: capsule(off(s.chest, up, -9), woman ? 9.4 : 10.4, off(s.chest, up, -3), 6.5), tone: "body" },
      ...edge(leg(0, "body")),
      { d: dot(s.hip, woman ? 10.4 : 9.7), tone: "body" });
  }
  // Head: a plain oval, no face; a woman has her hair in a bun.
  out.push({ d: capsule(s.chest, 4, s.neck, 3.6), tone: "body" }, { d: capsule(off(s.head, hd, -2), 7.4, off(s.head, hd, 2.4), 8), tone: "body" });
  if (woman) {
    const bk = fv ? hd : hd + 62;
    out.push({ d: dot(off(s.head, bk, fv ? 12.4 : 11.6), 4.4), tone: "hair" });
    out.push({ d: capsule(off(s.head, fv ? hd : hd + 34, 4.6), 6.6, off(s.head, fv ? hd : hd + 70, fv ? 5.4 : 4), 6.4), tone: "hair" });
  }
  const near = hi.filter((h) => h.tone === "hi");
  const armZone = m.hi.some((z) => z === "shoulder" || z === "biceps" || z === "triceps" || z === "forearm");
  if (fv) out.push(...near);
  else {
    const isArm = (z: Zone) => z === "shoulder" || z === "biceps" || z === "triceps" || z === "forearm";
    out.push(...m.hi.filter((z) => !isArm(z)).flatMap((z) => lit(z, s, fv)).filter((h) => h.tone === "hi"));
    out.push(...edge(arm(0, "body")));
    if (armZone) out.push(...m.hi.filter(isArm).flatMap((z) => lit(z, s, fv)).filter((h) => h.tone === "hi"));
  }
  out.push(...things.flatMap((t) => t.front));
  return out;
}
