// The drawn movement: still in the lists, moving in the viewer and during the workout.
import { useEffect, useMemo, useState } from "preact/hooks";
import { shapes } from "./draw";
import { moveOf, type MoveId } from "./moves";
import { bounds, cycleSec, frame } from "./rig";
import "./motion.css";

const still = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The working position is what tells an exercise apart, so a still picture shows it: the far end of the movement. */
const STILL_AT = 0.47;

export function MotionFigure({ move, woman, animate = false, aspect = 1, class: cls, label, at }: {
  move: MoveId; woman: boolean; animate?: boolean; aspect?: number; class?: string; label?: string; at?: number;
}) {
  const m = moveOf(move);
  const [phase, setPhase] = useState(at ?? STILL_AT);
  useEffect(() => {
    if (!animate || still()) { setPhase(at ?? STILL_AT); return; }
    let id = 0, last = 0;
    const from = performance.now(), len = cycleSec(m) * 1000;
    const step = (t: number) => {
      id = requestAnimationFrame(step);
      if (t - last < 30) return; // about 30 pictures a second is smooth enough and spares the battery
      last = t;
      setPhase((Math.max(0, t - from) % len) / len);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [move, animate]);
  const box = useMemo(() => {
    const [x0, y0, x1, y1] = bounds(m);
    let w = x1 - x0, h = y1 - y0;
    const cx = (x0 + x1) / 2;
    let bottom = y0;
    if (w / h < aspect) w = h * aspect;
    else { const nh = w / aspect; bottom -= (nh - h) * 0.42; h = nh; }
    const pad = Math.max(w, h) * 0.05;
    return `${(cx - w / 2 - pad).toFixed(1)} ${(-(bottom + h) - pad).toFixed(1)} ${(w + pad * 2).toFixed(1)} ${(h + pad * 2).toFixed(1)}`;
  }, [move, aspect]);
  const list = shapes(m, frame(m, phase), woman);
  const glow = m.glow && animate && !still() ? 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, phase / 0.94)) : undefined;
  return (
    <svg class={`motion ${cls ?? ""}`} viewBox={box} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
      {list.map((s) => (s.w ? <path d={s.d} class={`m-${s.tone} st`} stroke-width={s.w} /> : <path d={s.d} class={`m-${s.tone}`} opacity={s.tone === "hi" ? glow : undefined} />))}
    </svg>
  );
}
