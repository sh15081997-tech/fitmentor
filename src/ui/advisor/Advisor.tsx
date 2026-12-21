// «Разбор с ИИ» (ui/advisor/AdvisorViews.kt): the folded card at the top of «Прогресс», the chat and the favorites.
import { useEffect, useRef, useState } from "preact/hooks";
import { ADVISOR_ACTIONS, type AiQuick } from "../../ai/advisor";
import { TITLE, parseProvider } from "../../ai/providers";
import { dateOf, epochDay } from "../../dates";
import { useAppState } from "../../store";
import { Icons } from "../icons";
import { Window } from "../kit";
import { avm, useAvm, type AdvisorMsg } from "./vm";
import "./advisor.css";

const MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const savedAt = (ms: number) => { const d = dateOf(epochDay(new Date(ms))); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };

function useProviderTitle(): string | null {
  const s = useAppState();
  const p = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  return p ? TITLE[p] : null;
}

// ---------------------------------------------------------------- card at the top of «Прогресс»

export function AdvisorCard() {
  const vm = useAvm();
  const s = useAppState();
  const provider = useProviderTitle();
  const favorites = s.data.advisorFavorites.filter((f) => f.text.trim()).length;
  const open = vm.expanded;
  return (
    <section class="card adv-card">
      <button class="adv-head" aria-expanded={open} onClick={() => vm.toggleExpanded()}>
        <span class="pbadge accent"><Icons.Sparkle /></span>
        <span class="grow">
          <b>Разбор с ИИ</b>
          {!open && <span class="muted small">успехи, пропуски и что исправить</span>}
        </span>
        <Icons.ChevronDown class={`adv-chevron${open ? " up" : ""}`} aria-label={open ? "Свернуть" : "Развернуть"} />
      </button>
      {open && (
        <div class="adv-body">
          <p class="muted small">
            {provider
              ? `${provider} смотрит все ваши данные и честно разбирает, что получается, а что нет`
              : "Чтобы получить разбор, подключите ИИ в разделе «Профиль → ИИ»."}
          </p>
          <div class="adv-chips">
            {ADVISOR_ACTIONS.map((a) => <button class="chip" onClick={() => vm.ask(a)}>{a.title}</button>)}
            <button class="chip" onClick={() => vm.open("chat")}><Icons.Edit /> Свой вопрос</button>
            <button class="chip" onClick={() => vm.open("favorites")}><Icons.Star /> Избранное · {favorites}</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Ready questions on other screens: tapping one opens the chat with the answer. */
export function AskAiChips({ quicks, onAsk }: { quicks: AiQuick[]; onAsk?: () => void }) {
  return (
    <div class="adv-quick">
      <span class="muted small"><Icons.Sparkle /> Спросить ИИ</span>
      <div class="adv-chips">
        {quicks.map((q) => <button class="chip" onClick={() => { onAsk?.(); avm.askQuick(q); }}>{q.label}</button>)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- chat and favorites

export function AdvisorScreens() {
  const vm = useAvm();
  useEffect(() => {
    document.body.classList.add("in-advisor");
    return () => document.body.classList.remove("in-advisor");
  }, []);
  return vm.route === "favorites" || vm.route === "chat-favorites" ? <Favorites /> : <Chat />;
}

function Chat() {
  const vm = useAvm();
  const [input, setInput] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: vm.partial ? "auto" : "smooth" });
  }, [vm.messages.length, vm.running, vm.error, vm.partial.length > 0 ? Math.floor(vm.partial.length / 120) : 0]);
  const canSend = input.trim().length > 0 && !vm.running;
  const sendNow = () => { if (canSend) { vm.send(input); setInput(""); } };

  return (
    <div class="screen adv-chat">
      <div class="page-top">
        <button class="round small" aria-label="Назад" onClick={() => vm.back()}><Icons.Back /></button>
        <h1 class="grow">Разбор с ИИ</h1>
        <button class="round small" aria-label="Избранное" onClick={() => vm.open("chat-favorites")}><Icons.Star /></button>
        <button class="round small" aria-label="Очистить разговор" onClick={() => vm.messages.length && setConfirmClear(true)}><Icons.Trash /></button>
      </div>

      <p class="muted small">Разговор очищается, когда вы выходите с этого экрана. Важные ответы сохраняйте в избранное — звёздочкой ☆.</p>
      <div class="adv-chips">
        {ADVISOR_ACTIONS.map((a) => <button class="chip" disabled={vm.running} onClick={() => vm.ask(a)}>{a.title}</button>)}
      </div>

      <div class="adv-msgs" aria-live="polite">
        {vm.messages.map((m) => (m.fromUser ? <div class="adv-me">{m.text}</div> : <AiBubble m={m} />))}
        {vm.running && (vm.partial
          ? <div class="adv-ai writing"><p>{vm.partial}<i class="caret" /></p></div>
          : <div class="adv-thinking"><span class="spinner" /> Смотрю ваши данные…</div>)}
        {vm.error && (
          <div class="adv-error">
            <p>{vm.error}</p>
            <button class="btn secondary" onClick={() => vm.retry()}><Icons.Refresh /> Повторить</button>
          </div>
        )}
        <div ref={end} />
      </div>

      <div class="adv-input">
        <textarea
          rows={1}
          value={input}
          placeholder="Спросите о питании, тренировках, сне…"
          aria-label="Ваш вопрос"
          onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendNow(); } }}
        />
        <button class={`round${canSend ? " accent-solid" : ""}`} aria-label="Отправить" disabled={!canSend} onClick={sendNow}><Icons.ChevronRight /></button>
      </div>

      {confirmClear && (
        <Window
          title="Очистить разговор?"
          onClose={() => setConfirmClear(false)}
          actions={<>
            <button class="btn secondary" onClick={() => setConfirmClear(false)}>Отмена</button>
            <button class="btn" onClick={() => { vm.clear(); setConfirmClear(false); }}>Очистить</button>
          </>}
        >
          <p>Сообщения удалятся. То, что вы сохранили в избранное, останется.</p>
        </Window>
      )}
    </div>
  );
}

function AiBubble({ m }: { m: AdvisorMsg }) {
  const vm = useAvm();
  const saved = vm.isSaved(m);
  return (
    <div class="adv-ai">
      <p>{m.text}</p>
      <button class={`adv-star${saved ? " on" : ""}`} aria-pressed={saved} onClick={() => void vm.toggleFavorite(m)}>
        <Icons.Star /> {saved ? "В избранном" : "В избранное"}
      </button>
    </div>
  );
}

function Favorites() {
  const vm = useAvm();
  const s = useAppState();
  // Old Android 1.11 entries that hold only a collection text (no answer) are not shown.
  const list = s.data.advisorFavorites.filter((f) => f.text.trim()).sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div class="screen adv-fav">
      <div class="page-top">
        <button class="round small" aria-label="Назад" onClick={() => vm.back()}><Icons.Back /></button>
      </div>
      <header class="screen-head"><h1>Избранное</h1></header>
      {list.length === 0 && (
        <div class="card">
          <h2>Пока пусто</h2>
          <p class="muted">Нажмите ☆ у ответа ИИ — и он сохранится здесь навсегда (и попадёт в резервную копию).</p>
        </div>
      )}
      {list.map((f) => (
        <div class="card">
          <div class="row-between">
            <div class="grow">
              <h2 class="card-title">{f.question || "Ответ ИИ"}</h2>
              <span class="muted small">{savedAt(f.createdAt)}</span>
            </div>
            <button class="round small danger" aria-label="Удалить из избранного" onClick={() => void vm.removeFavorite(f.id)}><Icons.Trash /></button>
          </div>
          <p class="adv-text">{f.text}</p>
        </div>
      ))}
    </div>
  );
}
