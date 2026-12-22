// Colours of the app: the background palette, the accent, light or dark. Women get the powder palette unless they choose.
import type { Appearance, State } from "../store";
import { appearanceOf, profileOf } from "../store";

export type PaletteId = "GREEN" | "ROSE" | "LAVENDER";
export const PALETTES: { id: PaletteId; label: string; accent: string; bg: [string, string] }[] = [
  { id: "GREEN", label: "Живой воздух", accent: "GREEN", bg: ["#E5EFEC", "#10211F"] },
  { id: "ROSE", label: "Пудровая", accent: "PINK", bg: ["#F6EAEC", "#24171C"] },
  { id: "LAVENDER", label: "Лаванда", accent: "PURPLE", bg: ["#EDEAF5", "#1B1826"] },
];
/** [light, dark] */
export const ACCENTS: Record<string, [string, string]> = {
  GREEN: ["#0B6B55", "#7ADCBD"], MINT: ["#0A6673", "#7CD5E2"], BLUE: ["#1C58B0", "#9CC4FF"], INDIGO: ["#4A4CB8", "#B9BCFF"],
  PURPLE: ["#7A3FA6", "#DAB4F5"], PINK: ["#A8285C", "#FFAFC8"], ORANGE: ["#8F4708", "#FFC08A"], RED: ["#A62D24", "#FFB3AB"],
};
export const ACCENT_NAME: Record<string, string> = {
  GREEN: "Зелёный", MINT: "Бирюзовый", BLUE: "Синий", INDIGO: "Индиго", PURPLE: "Фиолетовый", PINK: "Розовый", ORANGE: "Оранжевый", RED: "Красный",
};

/** What is on now. An accent chosen on the phone with Android comes in the backup and is kept; the plain green there is just the default. */
export function lookOf(s: State): { look: Appearance; palette: PaletteId; accent: string; accentPref: string } {
  const look = appearanceOf(s);
  const saved = s.prefs.web_palette;
  const palette = PALETTES.find((p) => p.id === saved)?.id ?? (profileOf(s)?.sex === "FEMALE" ? "ROSE" : "GREEN");
  const accentPref = s.prefs.web_accent ?? (look.accent !== "GREEN" && ACCENTS[look.accent] ? look.accent : "AUTO");
  const accent = ACCENTS[accentPref] ? accentPref : PALETTES.find((p) => p.id === palette)!.accent;
  return { look, palette, accent, accentPref };
}
