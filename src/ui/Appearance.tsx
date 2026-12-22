// «Профиль» → «Оформление»: light or dark, the colours of the app.
import { setPref, useAppState } from "../store";
import { Chips, Q } from "./controls";
import { Sheet } from "./kit";
import { ACCENTS, ACCENT_NAME, PALETTES, lookOf } from "./look";

export function AppearanceSheet({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const { look, palette, accentPref } = lookOf(s);
  const dark = document.documentElement.dataset.theme === "dark" ? 1 : 0;
  const setLook = (v: Partial<typeof look>) => setPref("appearance", JSON.stringify({ ...look, ...v }));
  return (
    <Sheet title="Оформление" sub="Меняется сразу" onClose={onClose}>
      <Q>Цвета</Q>
      <div class="look-opts">
        {PALETTES.map((p) => (
          <button class={`look${palette === p.id ? " on" : ""}`} aria-pressed={palette === p.id} onClick={() => setPref("web_palette", p.id)}>
            <i style={{ background: p.bg[dark], "--c": ACCENTS[p.accent][dark] } as Record<string, string>} />{p.label}
          </button>
        ))}
      </div>
      <Q hint="Кнопки, шкалы и выделение">Главный цвет</Q>
      <Chips items={[{ id: "AUTO", label: "Как в наборе" }]} isOn={() => accentPref === "AUTO"} onTap={() => setPref("web_accent", "AUTO")} />
      <div class="swatches">
        {Object.entries(ACCENTS).map(([id, c]) => (
          <button class={accentPref === id ? "on" : ""} aria-label={ACCENT_NAME[id]} aria-pressed={accentPref === id} style={{ "--c": c[dark] } as Record<string, string>} onClick={() => setPref("web_accent", id)} />
        ))}
      </div>
      <Q>Тема</Q>
      <Chips items={[{ id: "AUTO", label: "Как на телефоне" }, { id: "LIGHT", label: "Светлая" }, { id: "DARK", label: "Тёмная" }]} isOn={(id) => look.theme === id} onTap={(id) => setLook({ theme: id as typeof look.theme })} />
      <Q>Размер текста</Q>
      <Chips items={[{ id: "NORMAL", label: "Обычный" }, { id: "LARGE", label: "Крупный" }, { id: "HUGE", label: "Очень крупный" }]} isOn={(id) => look.textSize === id} onTap={(id) => setLook({ textSize: id })} />
    </Sheet>
  );
}
