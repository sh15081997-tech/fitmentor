// «Выберите ИИ»: provider, how to get a key, the key itself (checked for free before saving).
import { useEffect, useState } from "preact/hooks";
import { AiError, verifyKey } from "../ai/client";
import { getKey, masked, setKey } from "../ai/keys";
import { BADGE, DESCRIPTION, GUIDE, PLACEHOLDER, PROVIDERS, SITE, TITLE, guideTitle, keyFormatError, type AiProvider } from "../ai/providers";
import { setPref } from "../store";
import { Errors, Opt } from "./controls";
import { toast } from "./kit";

export const KEY_NOTE: Record<AiProvider, string> = {
  GEMINI: "Проверка ключа бесплатна. По умолчанию для всех задач — модель gemini-3.5-flash-lite.",
  CLAUDE: "Проверка ключа бесплатна. Дальше каждый запрос к ИИ списывает небольшую сумму с вашего баланса Anthropic.",
  OPENAI: "Проверка ключа бесплатна. Модель по умолчанию — «Авто»: приложение само берёт самую новую подходящую из списка ChatGPT.",
  DEEPSEEK: "Проверка ключа бесплатна. Модель по умолчанию — «Авто»: приложение само берёт самую новую подходящую из списка DeepSeek.",
};

export interface KeyState {
  provider: AiProvider | null;
  saved: string | null;
  input: string;
  checking: boolean;
  error: string | null;
}

/** State and actions of the key form, shared by the questionnaire page and the Profile window. */
export function useKeyForm(initial: AiProvider | null) {
  const [st, setSt] = useState<KeyState>({ provider: initial, saved: null, input: "", checking: false, error: null });
  useEffect(() => {
    if (!st.provider) return;
    let live = true;
    getKey(st.provider).then((k) => live && setSt((s) => ({ ...s, saved: k })));
    return () => { live = false; };
  }, [st.provider]);

  const choose = (p: AiProvider) => setSt({ provider: p, saved: null, input: "", checking: false, error: null });
  const setInput = (v: string) => setSt((s) => ({ ...s, input: v.trim(), error: null }));

  /** Format check, then a free model-list call; saves the key and the provider. */
  const verifyAndSave = async (): Promise<boolean> => {
    const p = st.provider;
    if (!p) return false;
    const fmt = keyFormatError(p, st.input);
    if (fmt) { setSt((s) => ({ ...s, error: fmt })); return false; }
    setSt((s) => ({ ...s, checking: true, error: null }));
    try {
      await verifyKey(p, st.input);
      await setKey(p, st.input);
      await setPref("ai_provider", p);
      setSt((s) => ({ ...s, checking: false, saved: s.input, input: "" }));
      toast(`Ключ ${TITLE[p]} сохранён`);
      return true;
    } catch (e) {
      setSt((s) => ({ ...s, checking: false, error: e instanceof AiError ? e.message : "Не получилось проверить ключ. Попробуйте ещё раз." }));
      return false;
    }
  };

  /** A saved key for the chosen provider: just switch to it. */
  const useSaved = async () => {
    if (st.provider) await setPref("ai_provider", st.provider);
  };

  return { st, choose, setInput, verifyAndSave, useSaved };
}

export function KeyForm({ form }: { form: ReturnType<typeof useKeyForm> }) {
  const { st, choose, setInput } = form;
  const [visible, setVisible] = useState(false);
  const p = st.provider;
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {PROVIDERS.map((x) => <Opt label={TITLE[x]} badge={BADGE[x]} on={p === x} onClick={() => choose(x)} />)}
      </div>
      {!p ? (
        <p class="note">Выберите ИИ: Claude, Gemini, ChatGPT или DeepSeek. Ниже появится инструкция, как получить ключ. Выбор можно поменять в любой момент в «Профиле».</p>
      ) : (
        <>
          <p class="note">{DESCRIPTION[p]}</p>
          <section class="card">
            <h2>{guideTitle(p)}</h2>
            <ol class="guide" style={{ marginTop: 12 }}>{GUIDE[p].map((g) => <li>{g}</li>)}</ol>
            <div class="actions"><a class="btn secondary" href={SITE[p][1]} target="_blank" rel="noopener noreferrer">Открыть {SITE[p][0]}</a></div>
          </section>
          {st.saved && <p class="note">Ключ уже сохранён ({masked(st.saved)}). Можно ввести новый, чтобы заменить его.</p>}
          <div class="field">
            <label for="ai-key">Ключ {TITLE[p]} API</label>
            <div class="with-btn">
              <input id="ai-key" type={visible ? "text" : "password"} autoComplete="off" autoCapitalize="off" spellcheck={false}
                placeholder={PLACEHOLDER[p]} value={st.input} onInput={(e) => setInput((e.target as HTMLInputElement).value)} />
              <button class="btn text" type="button" onClick={() => setVisible(!visible)}>{visible ? "Скрыть" : "Показать"}</button>
            </div>
          </div>
          {st.error && <Errors list={[st.error]} />}
          <p class="fine">{KEY_NOTE[p]} Ключ хранится только на этом устройстве и не попадает в резервную копию.</p>
        </>
      )}
    </>
  );
}
