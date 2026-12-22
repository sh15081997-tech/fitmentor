import { useEffect, useState } from "preact/hooks";
import { appearanceOf, hasData, refreshWomanNorms, useAppState } from "../store";
import { AdvisorScreens } from "./advisor/Advisor";
import { useAvm } from "./advisor/vm";
import { FoodTab } from "./food/FoodTab";
import { Home } from "./Home";
import { Icons } from "./icons";
import { toast, ToastHost } from "./kit";
import { Onboarding } from "./Onboarding";
import { ProfileScreen } from "./Profile";
import { NewAchievementsDialog, useAchievementUnlocker } from "./progress/Achievements";
import { ProgressTab } from "./progress/ProgressTab";
import { useWvm } from "./workouts/vm";
import { WorkoutsTab } from "./workouts/WorkoutsTab";

type Tab = "home" | "workouts" | "food" | "progress" | "profile";

const TABS: { id: Tab; label: string; Icon: (p: any) => any }[] = [
  { id: "home", label: "Главная", Icon: Icons.Home },
  { id: "workouts", label: "Тренировки", Icon: Icons.Workouts },
  { id: "food", label: "Питание", Icon: Icons.Food },
  { id: "progress", label: "Прогресс", Icon: Icons.Progress },
  { id: "profile", label: "Профиль", Icon: Icons.Profile },
];

const ACCENTS: Record<string, [string, string]> = {
  GREEN: ["#0B6B55", "#7ADCBD"], MINT: ["#0A6673", "#7CD5E2"], BLUE: ["#1C58B0", "#9CC4FF"], INDIGO: ["#4A4CB8", "#B9BCFF"],
  PURPLE: ["#7A3FA6", "#DAB4F5"], PINK: ["#A8285C", "#FFAFC8"], ORANGE: ["#8F4708", "#FFC08A"], RED: ["#A62D24", "#FFB3AB"],
};

function useSystemDark() {
  const q = window.matchMedia?.("(prefers-color-scheme: dark)");
  const [dark, setDark] = useState(!!q?.matches);
  useEffect(() => {
    const l = (e: MediaQueryListEvent) => setDark(e.matches);
    q?.addEventListener?.("change", l);
    return () => q?.removeEventListener?.("change", l);
  }, []);
  return dark;
}

export function App() {
  const s = useAppState();
  const wvm = useWvm();
  const avm = useAvm();
  useAchievementUnlocker(s);
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || "home");
  const look = appearanceOf(s);
  const systemDark = useSystemDark();
  const dark = look.theme === "DARK" || (look.theme === "AUTO" && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? "dark" : "light";
    root.dataset.text = look.textSize;
    root.dataset.simple = String(look.simpleGraphics);
    const [light, night] = ACCENTS[look.accent] ?? ACCENTS.GREEN;
    const a = dark ? night : light;
    root.style.setProperty("--accent", a);
    root.style.setProperty("--accent-soft", a + "1F");
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#10211F" : "#E5EFEC"));
  }, [dark, look.accent, look.textSize, look.simpleGraphics]);

  const go = (t: Tab) => {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  };

  // The questionnaire stays open until its last screen, even though the profile is saved before the calculation.
  const [wizard, setWizard] = useState<"first" | "edit" | null>(null);
  useEffect(() => {
    if (s.ready && wizard == null && !hasData(s)) setWizard("first");
  }, [s.ready]);

  // The norms follow the pregnancy week and the baby's age: checked at start and when the app is opened again.
  useEffect(() => {
    if (!s.ready) return;
    const check = () => { if (!document.hidden) void refreshWomanNorms().then((m) => m && toast(m)); };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [s.ready]);

  // The food database is fetched in the background soon after start, so it also works offline later.
  useEffect(() => {
    if (!s.ready) return;
    const t = setTimeout(() => { import("../food/library").then((m) => m.loadLibrary()).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, [s.ready]);

  if (!s.ready) return null;

  if (wizard) {
    return (
      <>
        <Onboarding edit={wizard === "edit"} onDone={() => { setWizard(null); go("home"); }} />
        <ToastHost />
      </>
    );
  }

  return (
    <>
      {avm.route && <AdvisorScreens />}
      <div style={avm.route ? { display: "none" } : undefined}>
        {tab === "home" && <Home onOpenProfile={() => go("profile")} onStart={() => setWizard("first")} onOpenWorkouts={() => go("workouts")} />}
        {tab === "profile" && <ProfileScreen onEditProfile={() => setWizard(hasData(s) ? "edit" : "first")} />}
        {tab === "food" && (hasData(s) ? <FoodTab /> : <NeedProfile title="Питание" onStart={() => setWizard("first")} />)}
        {tab === "workouts" && (hasData(s) ? <WorkoutsTab /> : <NeedProfile title="Тренировки" onStart={() => setWizard("first")} />)}
        {tab === "progress" && (hasData(s) ? <ProgressTab /> : <NeedProfile title="Прогресс" onStart={() => setWizard("first")} />)}
      </div>
      <NewAchievementsDialog s={s} paused={tab === "workouts" && (wvm.route.name === "session" || wvm.route.name === "celebrate")} />
      <nav class="tabbar" aria-label="Разделы">
        {TABS.map(({ id, label, Icon }) => (
          <button class={tab === id ? "on" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </nav>
      <ToastHost />
    </>
  );
}

function NeedProfile({ title, onStart }: { title: string; onStart: () => void }) {
  return (
    <div class="screen">
      <header class="screen-head"><h1>{title}</h1></header>
      <div class="card">
        <h2>Сначала анкета</h2>
        <p>Чтобы считать нормы и составлять план, ФитМентору нужны ваш рост, вес и цель.</p>
        <div class="actions"><button class="btn" onClick={onStart}>Заполнить анкету</button></div>
      </div>
    </div>
  );
}

