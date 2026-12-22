// «Профиль»: questionnaire and norms, AI connection, backup, install help and «О приложении».
import { useEffect, useState } from "preact/hooks";
import { analyzeWithAi } from "../ai/analysis";
import { AiError } from "../ai/client";
import { getKey, masked, setKey } from "../ai/keys";
import { parseProvider, TITLE } from "../ai/providers";
import { localAnalysis } from "../calc/forecast";
import * as Paces from "../calc/paces";
import { isPregnant, stateLabel } from "../calc/women";
import { dateOf, epochDay, shortDate } from "../dates";
import type { ProfileAnalysis } from "../model";
import { analysisOf, getState, profileOf, saveProfile, setPref, useAppState } from "../store";
import { KeyForm, useKeyForm } from "./AiSetup";
import { saveBackup, useOpenBackup, WHY_BACKUP } from "./Backup";
import { Errors } from "./controls";
import { Icons } from "./icons";
import { Sheet, toast, Window } from "./kit";
import { AnalysisRing, NormsView } from "./Norms";
import { WomanSheet } from "./WomanForm";
import { AppearanceSheet } from "./Appearance";
import { CycleSheet, cycleRow } from "./Cycle";
import { RecoverySheet } from "./Recovery";

export function ProfileScreen({ onEditProfile }: { onEditProfile: () => void }) {
  const s = useAppState();
  const p = profileOf(s);
  const a = analysisOf(s);
  const open = useOpenBackup();
  const [why, setWhy] = useState(false);
  const [install, setInstall] = useState(false);
  const [norms, setNorms] = useState(false);
  const [ai, setAi] = useState(false);
  const [woman, setWoman] = useState(false);
  const [cycle, setCycle] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [look, setLook] = useState(false);
  const last = s.lastBackupAt ? shortDate(dateOf(epochDay(new Date(s.lastBackupAt)))) : null;
  const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  const [savedKey, setSavedKey] = useState<string | null>(null);
  useEffect(() => { if (provider) getKey(provider).then(setSavedKey); else setSavedKey(null); }, [provider, ai]);

  return (
    <div class="screen">
      <header class="screen-head">
        <div class="over">{p?.name || "ФитМентор"}</div>
        <h1>Профиль</h1>
      </header>

      <div class="section-title">Анкета и нормы</div>
      <div class="card list" style={{ padding: 0 }}>
        {p && (
          <button class="list-row" onClick={() => setNorms(true)}>
            <span class="ico"><Icons.Flame /></span>
            <span class="t">Мои нормы<small>{a ? `${a.dailyCalories} ккал · Б ${a.proteinG} · Ж ${a.fatG} · У ${a.carbsG}` : "Ещё не рассчитаны"}</small></span>
            <Icons.ChevronRight class="chev" />
          </button>
        )}
        <button class="list-row" onClick={onEditProfile}>
          <span class="ico"><Icons.Edit /></span>
          <span class="t">{p ? "Изменить анкету" : "Заполнить анкету"}<small>{p ? "Цель, вес, образ жизни, привычки, тренировки" : "Около 5 минут"}</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
        {p?.sex === "FEMALE" && (
          <button class="list-row" onClick={() => setWoman(true)}>
            <span class="ico"><Icons.Heart /></span>
            <span class="t">Беременность и кормление<small>{stateLabel(p) || "Не отмечено"}</small></span>
            <Icons.ChevronRight class="chev" />
          </button>
        )}
        {p?.sex === "FEMALE" && !isPregnant(p) && (
          <button class="list-row" onClick={() => setRecovery(true)}>
            <span class="ico"><Icons.Workouts /></span>
            <span class="t">Восстановление после родов<small>Диастаз, тазовое дно, осанка</small></span>
            <Icons.ChevronRight class="chev" />
          </button>
        )}
        {p?.sex === "FEMALE" && !isPregnant(p) && (
          <button class="list-row" onClick={() => setCycle(true)}>
            <span class="ico"><Icons.Calendar /></span>
            <span class="t">Календарь цикла<small>{cycleRow(s.prefs)}</small></span>
            <Icons.ChevronRight class="chev" />
          </button>
        )}
      </div>

      <div class="section-title">Вид</div>
      <div class="card list" style={{ padding: 0 }}>
        <button class="list-row" onClick={() => setLook(true)}>
          <span class="ico"><Icons.Palette /></span>
          <span class="t">Оформление<small>Цвета, светлая или тёмная тема, размер текста</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
      </div>

      <div class="section-title">Искусственный интеллект</div>
      <div class="card list" style={{ padding: 0 }}>
        <button class="list-row" onClick={() => setAi(true)}>
          <span class="ico"><Icons.Sparkle /></span>
          <span class="t">ИИ<small>{provider && savedKey ? `${TITLE[provider]} · ключ ${masked(savedKey)}` : "Не подключён — нормы считаются по формулам"}</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
      </div>

      <div class="section-title">Резервная копия</div>
      <div class="card list" style={{ padding: 0 }}>
        <button class="list-row" onClick={() => saveBackup()}>
          <span class="ico"><Icons.Save /></span>
          <span class="t">Сделать копию<small>{last ? `Последняя: ${last}` : "Копий ещё не было"}</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
        <button class="list-row" onClick={open.pick}>
          <span class="ico"><Icons.Open /></span>
          <span class="t">Открыть копию<small>Файл из ФитМентора на iPhone или Android</small></span>
          <Icons.ChevronRight class="chev" />
        </button>
        <button class="list-row" onClick={() => setWhy(true)}>
          <span class="ico"><Icons.Info /></span>
          <span class="t">Зачем это нужно</span>
          <Icons.ChevronRight class="chev" />
        </button>
      </div>

      <div class="section-title">О приложении</div>
      <div class="card list" style={{ padding: 0 }}>
        <button class="list-row" onClick={() => setInstall(true)}>
          <span class="ico"><Icons.Home /></span>
          <span class="t">Как поставить на экран «Домой»</span>
          <Icons.ChevronRight class="chev" />
        </button>
        <div class="list-row" style={{ cursor: "default" }}>
          <span class="ico"><Icons.Sparkle /></span>
          <span class="t">Версия<small>веб 0.4 · данные совместимы с Android 1.19</small></span>
        </div>
      </div>

      {open.view}
      {why && <Window title="Зачем резервная копия" onClose={() => setWhy(false)}><p>{WHY_BACKUP}</p></Window>}
      {install && (
        <Window title="На экран «Домой»" onClose={() => setInstall(false)}>
          <p>1. Откройте этот сайт в Safari.</p>
          <p>2. Нажмите «Поделиться» — квадрат со стрелкой вверх.</p>
          <p>3. Выберите «На экран „Домой“» и нажмите «Добавить».</p>
          <p>ФитМентор появится среди приложений и будет открываться на весь экран. Данные сохраняются только в этом значке.</p>
        </Window>
      )}
      {norms && p && <NormsScreen onClose={() => setNorms(false)} />}
      {woman && p && <WomanSheet onClose={() => setWoman(false)} />}
      {recovery && <RecoverySheet onClose={() => setRecovery(false)} />}
      {cycle && <CycleSheet onClose={() => setCycle(false)} />}
      {look && <AppearanceSheet onClose={() => setLook(false)} />}
      {ai && <AiScreen onClose={() => setAi(false)} />}
    </div>
  );
}

function NormsScreen({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const p = profileOf(s)!;
  const saved = analysisOf(s);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;

  const setRate = async (rate: number) => {
    if (!saved) return;
    const np = Paces.withRate(p, rate, epochDay());
    await saveProfile(np, Paces.applyRate(saved, np, rate));
  };
  const recalc = async (withAi: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      let a: ProfileAnalysis;
      if (withAi && provider) a = await analyzeWithAi({ provider, prefs: getState().prefs }, p, saved?.pace ?? null);
      else a = localAnalysis(p, saved?.pace ?? null);
      await saveProfile(p, a);
      toast(withAi ? "Нормы пересчитаны с ИИ" : "Нормы пересчитаны по формулам");
    } catch (e) {
      setErr(e instanceof AiError ? e.message : "Не получилось связаться с ИИ. Проверьте интернет и попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Мои нормы" sub={Paces.hasPaces(p) ? "Сдвиньте темп — калории и срок пересчитаются сразу" : "Сколько есть и пить каждый день"} onClose={onClose}>
      {busy ? <AnalysisRing progress={0.5} /> : saved ? <NormsView a={saved} p={p} onRate={setRate} /> : <p class="note">Нормы ещё не рассчитаны.</p>}
      {err && <Errors list={[err]} />}
      {!busy && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {provider && <button class="btn wide" onClick={() => recalc(true)}><Icons.Sparkle /> Пересчитать с ИИ</button>}
          <button class="btn secondary wide" onClick={() => recalc(false)}>Пересчитать по формулам</button>
        </div>
      )}
    </Sheet>
  );
}

function AiScreen({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const current = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  const form = useKeyForm(current);
  const st = form.st;
  const savedKey = !!st.saved && !st.input;
  const [confirm, setConfirm] = useState(false);

  const save = async () => {
    if (savedKey) { await form.useSaved(); toast(`Теперь работает ${TITLE[st.provider!]}`); onClose(); return; }
    if (await form.verifyAndSave()) onClose();
  };
  const remove = async () => {
    if (!st.provider) return;
    await setKey(st.provider, null);
    if (current === st.provider) await setPref("ai_provider", undefined);
    setConfirm(false);
    toast(`Ключ ${TITLE[st.provider]} удалён с устройства`);
    onClose();
  };

  return (
    <Sheet title="ИИ" sub="Ключ хранится только в этом браузере и не попадает в резервную копию" onClose={onClose}>
      <KeyForm form={form} />
      {st.provider && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button class="btn wide" disabled={st.checking || (!savedKey && !st.input)} onClick={save}>
            {st.checking ? "Проверяю…" : savedKey ? (current === st.provider ? "Готово" : `Переключиться на ${TITLE[st.provider]}`) : "Проверить и сохранить"}
          </button>
          {st.saved && <button class="btn text wide" onClick={() => setConfirm(true)}>Удалить ключ {TITLE[st.provider]}</button>}
        </div>
      )}
      {confirm && st.provider && (
        <Window title="Удалить ключ?" onClose={() => setConfirm(false)}
          actions={<><button class="btn" onClick={remove}>Удалить</button><button class="btn text" onClick={() => setConfirm(false)}>Отмена</button></>}>
          <p>Ключ {TITLE[st.provider]} сотрётся с этого устройства. Чтобы снова пользоваться ИИ, его нужно будет вставить ещё раз.</p>
        </Window>
      )}
    </Sheet>
  );
}
