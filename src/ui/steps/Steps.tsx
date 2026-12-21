// Steps on the iPhone: a website can't read Apple «Здоровье», so steps are typed in or copied by a shortcut
// from the «Команды» app. They go into the same day rows as band data on Android, so «Сожжено» counts them.
import { useState } from "preact/hooks";
import { stepsKcal } from "../../calc/energy";
import { parseStepsText } from "../../calc/progress";
import { dateOf, epochDay } from "../../dates";
import { int, plural } from "../../format";
import { currentWeight, profileOf, setSteps, useAppState, type State } from "../../store";
import { Icons } from "../icons";
import { Window, toast } from "../kit";
import "../progress/progress.css";

const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const dayName = (day: number, today: number) => {
  if (day === today) return "Сегодня";
  if (day === today - 1) return "Вчера";
  const d = dateOf(day);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
};
const toIso = (day: number) => { const d = dateOf(day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fromIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return epochDay(new Date(y, m - 1, d)); };
export const stepsWord = (n: number) => plural(n, "шаг", "шага", "шагов");

export const stepsOn = (s: State, day: number) => s.data.healthDays.find((h) => h.epochDay === day)?.steps ?? null;

/** «Главная»: today's steps and what they burn; tap — the steps window. */
export function StepsCard({ s }: { s: State }) {
  const [open, setOpen] = useState(false);
  const today = epochDay();
  const steps = stepsOn(s, today);
  const p = profileOf(s)!;
  const kg = currentWeight(s, p);
  return (
    <>
      <section class="card tappable steps-card" onClick={() => setOpen(true)}>
        <span class="pbadge" style={{ color: "var(--steps)" }}><Icons.Steps /></span>
        <div class="grow">
          <div class="muted small">Шаги сегодня</div>
          <div class="num">{steps != null ? int(steps) : "—"}{steps != null && <span class="of"> · ≈ {int(stepsKcal(steps, kg))} ккал</span>}</div>
          {steps == null && <div class="muted small">Перенесите из «Здоровья» или впишите</div>}
        </div>
        <button class="round" style={{ color: "var(--steps)" }} aria-label="Записать шаги" onClick={(e) => { e.stopPropagation(); setOpen(true); }}><Icons.Plus /></button>
      </section>
      {open && <StepsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** «Шаги»: type in a day's steps, paste the shortcut's text, the last two weeks. */
export function StepsDialog({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const today = epochDay();
  const [mode, setMode] = useState<"today" | "yesterday" | "other">("today");
  const [other, setOther] = useState(today - 2);
  const day = mode === "today" ? today : mode === "yesterday" ? today - 1 : other;
  const existing = stepsOn(s, day);
  const [text, setText] = useState(existing != null ? String(existing) : "");
  const [paste, setPaste] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const n = text.trim() ? Number(text.replace(/\D/g, "")) : null;
  const valid = n != null && n >= 0 && n <= 150_000;
  const pick = (m: typeof mode, d = day) => {
    setMode(m);
    const target = m === "today" ? today : m === "yesterday" ? today - 1 : d;
    const v = stepsOn(s, target);
    setText(v != null ? String(v) : "");
  };
  const save = async () => {
    if (!valid) return;
    await setSteps([{ day, steps: n }]);
    toast("Шаги записаны");
  };
  const fromClipboard = async () => {
    let t = "";
    try { t = (await navigator.clipboard?.readText?.()) ?? ""; } catch { /* no permission: paste by hand */ }
    setPaste(t);
  };
  const recent = s.data.healthDays.filter((h) => h.steps != null && h.epochDay > today - 14).sort((a, b) => b.epochDay - a.epochDay);

  return (
    <>
      <Window title="Шаги" onClose={onClose} actions={<button class="btn secondary wide" onClick={onClose}>Закрыть</button>}>
        <p class="small muted">Сайт не может сам читать «Здоровье» на iPhone — Apple даёт доступ к нему только приложениям из App Store. Перенесите шаги «Командой» или впишите число.</p>
        <button class="btn wide" onClick={() => void fromClipboard()}><Icons.Steps /> Вставить из «Команды»</button>
        <button class="btn text" onClick={() => setHelp(true)}>Как настроить «Команду»</button>

        <h3 class="sub-title">Вписать вручную</h3>
        <div class="chips-row">
          <button class={`chip${mode === "today" ? " on" : ""}`} onClick={() => pick("today")}>Сегодня</button>
          <button class={`chip${mode === "yesterday" ? " on" : ""}`} onClick={() => pick("yesterday")}>Вчера</button>
          <button class={`chip${mode === "other" ? " on" : ""}`} onClick={() => pick("other", other)}>Другая</button>
        </div>
        {mode === "other" && (
          <input class="date-input" type="date" value={toIso(other)} max={toIso(today)} aria-label="Дата"
            onInput={(e) => { const v = (e.target as HTMLInputElement).value; if (v) { const d = Math.min(today, fromIso(v)); setOther(d); pick("other", d); } }} />
        )}
        <div class="steps-input">
          <input class="big-num" inputMode="numeric" placeholder="0" value={text} aria-label="Шагов за день"
            onInput={(e) => setText((e.target as HTMLInputElement).value.replace(/[^\d\s]/g, ""))} />
          <small>{n != null ? stepsWord(n) : "шагов"}</small>
        </div>
        {text.trim() !== "" && !valid && <p class="error-text center">Не больше 150 000 шагов за день</p>}
        <button class="btn wide" disabled={!valid} onClick={() => void save()}><Icons.Check /> Сохранить</button>
        <p class="muted small">Шаги идут в «Сожжено» на «Главной» — так дефицит считается точнее, чем по анкете.</p>

        {recent.length > 0 && (
          <>
            <h3 class="sub-title">Последние две недели</h3>
            <div class="w-list">
              {recent.map((h) => (
                <div class="w-row">
                  <span class="grow">{dayName(h.epochDay, today)}</span>
                  <b>{int(h.steps!)}</b>
                  <button class="round tiny plain" aria-label={`Удалить шаги за ${dayName(h.epochDay, today).toLowerCase()}`} onClick={() => void setSteps([{ day: h.epochDay, steps: null }])}><Icons.Trash /></button>
                </div>
              ))}
            </div>
          </>
        )}
      </Window>
      {paste != null && <PasteStepsDialog initial={paste} onClose={() => setPaste(null)} onHelp={() => { setPaste(null); setHelp(true); }} />}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </>
  );
}

/** What the shortcut copied: the days found, or a field to paste the text by hand. */
function PasteStepsDialog({ initial, onClose, onHelp }: { initial: string; onClose: () => void; onHelp: () => void }) {
  const today = epochDay();
  const [text, setText] = useState(initial);
  const found = parseStepsText(text, today);
  const save = async () => {
    await setSteps(found.map((f) => ({ day: f.day, steps: f.steps })));
    toast(`Шаги перенесены: ${found.length} ${plural(found.length, "день", "дня", "дней")}`);
    onClose();
  };
  return (
    <Window title="Шаги из «Команды»" onClose={onClose} actions={
      <>
        <button class="btn secondary" onClick={onClose}>Отмена</button>
        <button class="btn" disabled={!found.length} onClick={() => void save()}><Icons.Check /> Сохранить</button>
      </>
    }>
      {found.length > 0 ? (
        <>
          <p class="small">Нашлось {found.length} {plural(found.length, "день", "дня", "дней")}. Записанные раньше шаги за эти дни заменятся.</p>
          <div class="w-list">
            {[...found].reverse().map((f) => (
              <div class="w-row"><span class="grow">{dayName(f.day, today)}</span><b>{int(f.steps)}</b></div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p class="small">{initial.trim() ? "В скопированном тексте не нашлось дат с шагами." : "Буфер обмена пуст или iPhone не дал его прочитать."} Запустите «Команду» ещё раз или вставьте текст сюда: нажмите на поле и удерживайте → «Вставить».</p>
          <textarea class="paste-area" rows={6} value={text} placeholder="2026-12-20 8123" aria-label="Текст из «Команды»"
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
          <button class="btn text" onClick={onHelp}>Как настроить «Команду»</button>
        </>
      )}
    </Window>
  );
}

/** Step-by-step: a shortcut that copies the last 7 days of steps from «Здоровье». */
export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Window title="«Команда» для шагов" onClose={onClose}>
      <p class="small">Настраивается один раз. Потом достаточно запустить «Команду» и нажать в ФитМенторе «Вставить из «Команды»».</p>
      <ol class="steps-help">
        <li>Откройте на iPhone приложение <b>«Команды»</b> и нажмите <b>«+»</b>. Назовите команду, например, «Шаги для ФитМентора».</li>
        <li>Нажмите <b>«Добавить действие»</b> и найдите <b>«Найти образцы здоровья»</b>.</li>
        <li>В этом действии выберите тип <b>«Шаги»</b>, добавьте условие <b>«Дата начала» — «за последние 7 дней»</b>, <b>«Группировать по» — «День»</b>.</li>
        <li>Добавьте действие <b>«Повторить с каждым»</b>.</li>
        <li>Внутрь повтора добавьте <b>«Текст»</b>. Вставьте в него переменную <b>«Повторяемый объект»</b>, нажмите на неё и выберите <b>«Дата начала»</b>. Поставьте пробел, снова вставьте «Повторяемый объект» и выберите <b>«Значение»</b>.</li>
        <li>После «Конец повтора» добавьте <b>«Скопировать в буфер обмена»</b>.</li>
        <li>Готово. Команду удобно вынести на экран «Домой» или в виджет. При первом запуске iPhone спросит доступ к «Здоровью» — разрешите шаги.</li>
      </ol>
      <p class="muted small">Названия в «Командах» могут немного отличаться в разных версиях iOS. ФитМентору подходит любой текст, где в каждой строке есть дата и число шагов, например «2026-12-20 8123» или «20 дек. 2026 г. 8 123».</p>
    </Window>
  );
}
