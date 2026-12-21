// Backup: the weekly reminder on «Главная» and the save / open actions.
// On iPhone the file goes through the share sheet: «Сохранить в Файлы», AirDrop, Telegram…
import { useRef, useState } from "preact/hooks";
import { backupFileName, BackupError } from "../backup";
import { exportBackup, importBackup, markBackupDone, snoozeBackup } from "../store";
import { Icons } from "./icons";
import { toast, Window } from "./kit";

export const WHY_BACKUP =
  "Все ваши записи хранятся только на этом устройстве, никакого сервера нет. Если удалить значок ФитМентора с экрана " +
  "«Домой», сбросить Safari или потерять телефон, данные пропадут. Резервная копия — это один файл: сохраните его в «Файлы», " +
  "iCloud или отправьте себе в мессенджер. Из него всё восстанавливается за минуту, и на iPhone, и в Android-версии.";

/** Saves the backup file. Returns true when the user got the file (shared or downloaded). */
export async function saveBackup(): Promise<boolean> {
  const name = backupFileName();
  const file = new File([exportBackup()], name, { type: "application/json" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Резервная копия ФитМентора" });
      await markBackupDone();
      toast("Резервная копия сохранена");
      return true;
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return false;
      // Some browsers refuse sharing files: fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await markBackupDone();
  toast("Файл резервной копии скачан");
  return true;
}

export function BackupNudge() {
  const [why, setWhy] = useState(false);
  return (
    <section class="card">
      <div class="label" style={{ color: "var(--accent)" }}><Icons.Shield /> <span class="muted">Раз в неделю</span></div>
      <h2 style={{ marginTop: 10 }}>Сделайте резервную копию</h2>
      <p>Данные хранятся только на этом телефоне. Копия спасёт их, если значок удалят или телефон потеряется.</p>
      <div class="actions">
        <button class="btn" onClick={() => saveBackup()}><Icons.Save /> Сделать копию</button>
        <button class="btn text" onClick={() => setWhy(true)}>Зачем?</button>
        <button class="btn text" onClick={() => snoozeBackup(7)}>Через неделю</button>
      </div>
      {why && (
        <Window title="Зачем резервная копия" onClose={() => setWhy(false)}
          actions={<><button class="btn" onClick={() => { setWhy(false); saveBackup(); }}>Сделать копию</button><button class="btn text" onClick={() => setWhy(false)}>Закрыть</button></>}>
          <p>{WHY_BACKUP}</p>
        </Window>
      )}
    </section>
  );
}

/** Hidden file input + confirmation: opening a backup replaces everything on this device. */
export function useOpenBackup(onOpened?: () => void) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<string | null>(null);

  const pick = () => input.current?.click();
  const onFile = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = "";
    if (f) setPending(await f.text());
  };
  const confirm = async () => {
    const text = pending!;
    setPending(null);
    try {
      const summary = await importBackup(text);
      toast(`Копия открыта: ${summary}`);
      onOpened?.();
    } catch (err) {
      toast(err instanceof BackupError ? `Не получилось: ${err.message}` : "Не получилось открыть файл");
    }
  };

  const view = (
    <>
      <input ref={input} type="file" accept=".json,application/json,text/plain" hidden onChange={onFile} />
      {pending != null && (
        <Window title="Открыть резервную копию?" onClose={() => setPending(null)}
          actions={<><button class="btn" onClick={confirm}>Открыть</button><button class="btn text" onClick={() => setPending(null)}>Отмена</button></>}>
          <p>Все данные на этом устройстве заменятся данными из файла. Если здесь есть свежие записи, сначала сделайте копию.</p>
        </Window>
      )}
    </>
  );
  return { pick, view };
}
