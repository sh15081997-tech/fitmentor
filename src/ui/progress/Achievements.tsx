// Achievements: earned whenever the data changes, the grid in «Прогресс», and the «Новое достижение!» window
// shown anywhere in the app (ProgressViewModel.init / fresh, ProgressTab AchievementsGrid, NewAchievementsDialog).
import { useEffect, useState } from "preact/hooks";
import { ACHIEVEMENTS, achievementStats, unlockedIds, type Achievement } from "../../calc/progress";
import { dateOf, epochDay } from "../../dates";
import { hasData, markAchievementsSeen, unlockAchievements, type State } from "../../store";
import { Icons } from "../icons";
import { Window } from "../kit";
import { progressInput } from "./input";

const ICON: Record<string, (p: any) => any> = {
  dumbbell: Icons.Dumbbell, trophy: Icons.Trophy, calendar: Icons.Calendar, food: Icons.Food, drop: Icons.Drop,
  scale: Icons.Scale, flame: Icons.Flame, bolt: Icons.Bolt, target: Icons.Target, barbell: Icons.Barbell, steps: Icons.Steps,
};
export const achievementIcon = (key: string) => ICON[key] ?? Icons.Sparkle;

const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const fullDate = (ms: number) => { const d = dateOf(epochDay(new Date(ms))); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`; };

/** Checks the achievements 0.4 s after each change of the data. */
export function useAchievementUnlocker(s: State) {
  useEffect(() => {
    if (!s.ready || !hasData(s)) return;
    const t = setTimeout(() => {
      const ids = unlockedIds(achievementStats(progressInput(s)));
      if (ids.length) void unlockAchievements(ids);
    }, 400);
    return () => clearTimeout(t);
  }, [s.data, s.ready]);
}

/** «Новое достижение!»: the earned ones not shown yet. [paused] keeps it hidden during a workout. */
export function NewAchievementsDialog({ s, paused }: { s: State; paused: boolean }) {
  const unseen = new Set(s.data.achievements.filter((x) => !x.seen).map((x) => x.id));
  const fresh = ACHIEVEMENTS.map(([x]) => x).filter((x) => unseen.has(x.id));
  if (paused || !fresh.length) return null;
  const close = () => void markAchievementsSeen(fresh.map((x) => x.id));
  return (
    <Window title={fresh.length === 1 ? "Новое достижение!" : `Новые достижения: ${fresh.length}`} onClose={close}
      actions={<button class="btn wide" onClick={close}>Отлично!</button>}>
      <div class="pbadge big gold center-block"><Icons.Trophy /></div>
      <div class="ach-fresh">
        {fresh.map((x) => {
          const I = achievementIcon(x.icon);
          return (
            <div class="ach-line">
              <span class="pbadge gold soft"><I /></span>
              <div><b>{x.title}</b><div class="muted small">{x.description}</div></div>
            </div>
          );
        })}
      </div>
    </Window>
  );
}

/** Earned first (newest first), then the rest; tap one to read it. */
export function AchievementsGrid({ s }: { s: State }) {
  const [open, setOpen] = useState<{ a: Achievement; at: number | null } | null>(null);
  const got = new Map(s.data.achievements.map((x) => [x.id, x.unlockedAt]));
  const list = ACHIEVEMENTS.map(([x]) => ({ a: x, at: got.get(x.id) ?? null }));
  const sorted = [...list].sort((x, y) => (x.at == null ? 1 : 0) - (y.at == null ? 1 : 0) || (y.at ?? 0) - (x.at ?? 0));
  return (
    <>
      <div class="ach-grid">
        {sorted.map((item) => {
          const I = achievementIcon(item.a.icon);
          return (
            <button class={`ach-tile${item.at != null ? " got" : ""}`} onClick={() => setOpen(item)}>
              <span class={`pbadge${item.at != null ? " gold" : " soft"}`}><I /></span>
              <span class="t">{item.a.title}</span>
            </button>
          );
        })}
      </div>
      {open && (
        <Window title={open.a.title} onClose={() => setOpen(null)} actions={<button class="btn wide" onClick={() => setOpen(null)}>Ок</button>}>
          <div class={`pbadge big center-block${open.at != null ? " gold" : " soft"}`}>{(() => { const I = achievementIcon(open.a.icon); return <I />; })()}</div>
          <p class="center">{open.a.description}</p>
          <p class="center muted">{open.at != null ? `Получено ${fullDate(open.at)}` : "Ещё не получено"}</p>
        </Window>
      )}
    </>
  );
}

export const achievementsCount = (s: State) => {
  const ids = new Set(ACHIEVEMENTS.map(([x]) => x.id));
  return s.data.achievements.filter((x) => ids.has(x.id)).length;
};
