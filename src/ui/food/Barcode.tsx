// Barcode flow (ui/food/BarcodeViews.kt): camera scan → Open Food Facts → found (portion sheet)
// or not found → photo of the nutrition label read by the AI, or typed by hand.
import { useEffect, useRef, useState } from "preact/hooks";
import { fmtInput, num } from "../../food/library";
import { CameraError, startScan, type Scanner } from "../../food/scan";
import { Icons } from "../icons";
import { Busy, ErrorCard, NumField, TextField, Toggle, pickFile } from "./parts";
import type { BarcodeState, FoodVm } from "./vm";

export function BarcodeView({ vm, state }: { vm: FoodVm; state: BarcodeState }) {
  const labelButtons = (
    <>
      <button class="btn wide" onClick={() => pickFile(true, (f) => vm.readLabel(f))}><Icons.Camera /> Сфотографировать этикетку</button>
      <div class="row two">
        <button class="btn secondary" onClick={() => pickFile(false, (f) => vm.readLabel(f))}><Icons.Image /> Из галереи</button>
        <button class="btn secondary" onClick={() => vm.typeLabel()}><Icons.Edit /> Ввести вручную</button>
      </div>
    </>
  );

  switch (state.kind) {
    case "scan":
      return <ScanView vm={vm} />;
    case "loading":
      return <Busy title="Ищем товар" hint={`Штрихкод ${state.code} · открытая база Open Food Facts`} />;
    case "notFound":
      return (
        <>
          <div class="panel">
            <b>{state.offline ? "Нет связи с базой товаров" : "Товара нет в базе"}</b>
            <p class="note">
              {state.offline
                ? "Проверьте интернет — или добавьте товар по фото этикетки."
                : `Штрихкод ${state.code}. Сфотографируйте таблицу пищевой ценности — ИИ прочитает её, и товар сохранится у вас: в следующий раз найдётся сразу.`}
            </p>
          </div>
          {labelButtons}
        </>
      );
    case "label":
      if (state.running) return <Busy title="ИИ читает этикетку…" hint="Обычно несколько секунд" />;
      if (state.error) return <><ErrorCard message={state.error} />{labelButtons}</>;
      return <LabelForm vm={vm} state={state} />;
    case "manual":
      return <ManualCode vm={vm} error={state.error} />;
  }
}

function ScanView({ vm }: { vm: FoodVm }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let scanner: Scanner | null = null;
    let cancelled = false;
    startScan(video.current!, (code) => vm.onBarcode(code))
      .then((s) => { if (cancelled) s.stop(); else { scanner = s; setReady(true); } })
      .catch((e) => { if (!cancelled) vm.scanFailed(e instanceof CameraError ? e.message : "Сканер недоступен — введите цифры под штрихкодом."); });
    return () => { cancelled = true; scanner?.stop(); };
  }, []);
  return (
    <>
      <div class="scan-box">
        <video ref={video} playsInline muted />
        <div class="scan-frame" aria-hidden="true" />
        {!ready && <div class="scan-wait">Включаем камеру…</div>}
      </div>
      <p class="note">Наведите камеру на штрихкод на упаковке — он считается сам.</p>
      <button class="btn secondary wide" onClick={() => vm.scanFailed("")}><Icons.Edit /> Ввести цифры вручную</button>
    </>
  );
}

function ManualCode({ vm, error }: { vm: FoodVm; error: string | null }) {
  const [code, setCode] = useState("");
  return (
    <>
      {error && <div class="panel"><p class="note">{error}</p></div>}
      <label class="field">
        <span class="lbl">Цифры под штрихкодом</span>
        <input inputMode="numeric" value={code} onInput={(e) => { const v = (e.target as HTMLInputElement).value.replace(/\D/g, "").slice(0, 14); (e.target as HTMLInputElement).value = v; setCode(v); }} />
      </label>
      <button class="btn wide" disabled={code.length < 8} onClick={() => vm.onBarcode(code)}><Icons.Search /> Найти товар</button>
      <button class="btn secondary wide" onClick={() => vm.openScanner()}><Icons.Barcode /> Сканировать снова</button>
    </>
  );
}

function LabelForm({ vm, state }: { vm: FoodVm; state: Extract<BarcodeState, { kind: "label" }> }) {
  const r = state.reading;
  const [name, setName] = useState(r ? [r.name, r.brand].filter((x) => x.trim()).join(", ") : "");
  const [kcal, setKcal] = useState(r ? fmtInput(r.kcal100) : "");
  const [p, setP] = useState(r ? fmtInput(r.protein100) : "");
  const [f, setF] = useState(r ? fmtInput(r.fat100) : "");
  const [c, setC] = useState(r ? fmtInput(r.carbs100) : "");
  const [serving, setServing] = useState(r && r.servingGrams > 0 ? fmtInput(r.servingGrams) : "");
  const [pack, setPack] = useState(r && r.packageGrams > 0 ? fmtInput(r.packageGrams) : "");
  const [liquid, setLiquid] = useState(r?.liquid ?? false);
  const unit = liquid ? "мл" : "г";
  const k = num(kcal);
  return (
    <>
      <div class="panel">
        <b>{r ? "Проверьте, что ИИ прочитал" : "Свой продукт"}</b>
        <p class="note">{r ? (r.comment.trim() || `Значения на 100 ${unit}. Поправьте, если что-то не так.`) : "Перепишите значения с упаковки — на 100 г (или 100 мл)."}</p>
      </div>
      <TextField label="Название" value={name} onInput={setName} />
      <div class="nf-row"><NumField label="Ккал на 100 *" value={kcal} onInput={setKcal} /><NumField label="Белки" value={p} onInput={setP} /></div>
      <div class="nf-row"><NumField label="Жиры" value={f} onInput={setF} /><NumField label="Углеводы" value={c} onInput={setC} /></div>
      <div class="nf-row"><NumField label={`Порция, ${unit}`} value={serving} onInput={setServing} /><NumField label={`Упаковка, ${unit}`} value={pack} onInput={setPack} /></div>
      <Toggle label="Это напиток (значения на 100 мл)" on={liquid} onChange={setLiquid} />
      <button class="btn wide" disabled={k == null || !name.trim()} onClick={() => vm.saveLabelProduct(state.code, name, k ?? 0, num(p) ?? 0, num(f) ?? 0, num(c) ?? 0, num(serving), num(pack), liquid)}>
        <Icons.Check /> Сохранить и добавить
      </button>
      <p class="note">Товар сохранится в «Избранном» и найдётся по штрихкоду без интернета.</p>
    </>
  );
}
