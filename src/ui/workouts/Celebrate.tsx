// After a workout is saved (ui/workouts/CelebrationScreen.kt): confetti, praise, time / sets / calories.
import { useMemo } from "preact/hooks";
import { Icons } from "../icons";
import type { FinishedSummary } from "./vm";

const PRAISE = ["Отличная работа!", "Так держать!", "Ещё один шаг к цели!", "Вы молодец!", "Сильная тренировка!"];
const COLORS = ["var(--accent)", "var(--kcal)", "var(--water)", "var(--protein)", "var(--fat)", "var(--carbs)", "var(--sun)"];

export function Celebration({ summary, onDone }: { summary: FinishedSummary | null; onDone: () => void }) {
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], []);
  const pieces = useMemo(() => Array.from({ length: 54 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.9, dur: 2.3 + Math.random() * 0.9, rot: Math.random() * 720 - 360,
    color: COLORS[i % COLORS.length], w: 6 + Math.random() * 6, round: i % 3 === 0,
  })), []);
  const s = summary;
  return (
    <div class="screen celebrate">
      <div class="confetti" aria-hidden="true">
        {pieces.map((p) => (
          <i style={{
            left: `${p.left}%`, background: p.color, width: p.w, height: p.round ? p.w : p.w * 0.45, borderRadius: p.round ? "50%" : 2,
            animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, ["--rot" as string]: `${p.rot}deg`,
          }} />
        ))}
      </div>
      <div class="cele-body">
        <span class="cele-check"><Icons.Check /></span>
        <h1>{praise}</h1>
        {s && <p class="muted center">«{s.title}» завершена · это ваша {s.totalWorkouts}-я тренировка</p>}
        {s && (
          <div class="cele-stats">
            <div><small>Время</small><b style={{ color: "var(--accent)" }}>{s.minutes}</b><small>мин</small></div>
            <div><small>Подходы</small><b style={{ color: "var(--protein)" }}>{s.setsDone}</b><small>из {s.setsTotal}</small></div>
            <div><small>Сожжено</small><b style={{ color: "var(--kcal)" }}>{s.kcal}</b><small>ккал</small></div>
          </div>
        )}
      </div>
      <button class="btn wide" onClick={onDone}>Готово</button>
    </div>
  );
}
