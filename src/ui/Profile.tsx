// «Профиль» for now: backup, install help and «О приложении». The questionnaire and AI settings come next.
import { useState } from "preact/hooks";
import { dateOf, epochDay, shortDate } from "../dates";
import { profileOf, useAppState } from "../store";
import { saveBackup, useOpenBackup, WHY_BACKUP } from "./Backup";
import { Icons } from "./icons";
import { Window } from "./kit";

export function ProfileScreen() {
  const s = useAppState();
  const p = profileOf(s);
  const open = useOpenBackup();
  const [why, setWhy] = useState(false);
  const [install, setInstall] = useState(false);
  const last = s.lastBackupAt ? shortDate(dateOf(epochDay(new Date(s.lastBackupAt)))) : null;

  return (
    <div class="screen">
      <header class="screen-head">
        <div class="over">{p?.name || "ФитМентор"}</div>
        <h1>Профиль</h1>
      </header>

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
          <span class="t">Версия<small>веб 0.1 · данные совместимы с Android 1.19</small></span>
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
    </div>
  );
}
