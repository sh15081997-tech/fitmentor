// Barcode from the camera: the phone's own detector when the browser has one, otherwise ZXing
// (loaded only when the scanner opens). Formats as on Android: EAN-13, EAN-8, UPC-A, UPC-E.
export interface Scanner { stop: () => void }

export class CameraError extends Error {}

export async function startScan(video: HTMLVideoElement, onCode: (code: string) => void): Promise<Scanner> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("Браузер не даёт доступ к камере. Введите цифры под штрихкодом.");
  const Detector = (window as any).BarcodeDetector;
  if (Detector) {
    try {
      const formats: string[] = await Detector.getSupportedFormats?.() ?? [];
      const want = ["ean_13", "ean_8", "upc_a", "upc_e"].filter((f) => formats.includes(f));
      if (want.length) return await nativeScan(video, new Detector({ formats: want }), onCode);
    } catch {
      // fall through to ZXing
    }
  }
  return zxingScan(video, onCode);
}

async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    video.setAttribute("playsinline", "true");
    video.muted = true;
    await video.play();
    return stream;
  } catch (e) {
    throw cameraError(e);
  }
}

function cameraError(e: unknown): CameraError {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new CameraError("Нет доступа к камере. Разрешите его: Настройки айфона → Safari → Камера (или в настройках сайта) — либо введите цифры под штрихкодом.");
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return new CameraError("Камера не найдена. Введите цифры под штрихкодом.");
  return new CameraError("Не получилось включить камеру. Введите цифры под штрихкодом.");
}

async function nativeScan(video: HTMLVideoElement, detector: any, onCode: (code: string) => void): Promise<Scanner> {
  const stream = await openCamera(video);
  let stopped = false;
  const stop = () => {
    stopped = true;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const tick = async () => {
    if (stopped) return;
    try {
      const found = await detector.detect(video);
      const code = found?.[0]?.rawValue;
      if (code && !stopped) {
        stop();
        onCode(String(code));
        return;
      }
    } catch {
      // a frame that could not be read — try the next one
    }
    setTimeout(tick, 200);
  };
  tick();
  return { stop };
}

async function zxingScan(video: HTMLVideoElement, onCode: (code: string) => void): Promise<Scanner> {
  let lib: typeof import("@zxing/library");
  let browser: typeof import("@zxing/browser");
  try {
    [lib, browser] = await Promise.all([import("@zxing/library"), import("@zxing/browser")]);
  } catch {
    throw new CameraError("Не получилось загрузить сканер. Проверьте интернет или введите цифры под штрихкодом.");
  }
  const hints = new Map();
  hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [lib.BarcodeFormat.EAN_13, lib.BarcodeFormat.EAN_8, lib.BarcodeFormat.UPC_A, lib.BarcodeFormat.UPC_E]);
  hints.set(lib.DecodeHintType.TRY_HARDER, true);
  const reader = new browser.BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: 150 });
  let done = false;
  try {
    const controls = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      video,
      (result, _err, c) => {
        if (result && !done) {
          done = true;
          c.stop();
          onCode(result.getText());
        }
      },
    );
    return { stop: () => { done = true; controls.stop(); } };
  } catch (e) {
    throw cameraError(e);
  }
}

/** iPhone, iPod and iPad (an iPad says it is a Mac, but a Mac has no touch screen). */
export function isIos(nav: { userAgent: string; maxTouchPoints?: number } = navigator): boolean {
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/**
 * Dictation for «Голосом». Never on iOS: in an app opened from the home screen Safari's recognition may never report
 * the end (WebKit bug 321436) and the app hung; there the keyboard's own microphone is used instead.
 */
export function speechSupported(): boolean {
  return !isIos() && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function listen(onText: (text: string) => void, onEnd: (error: string | null) => void): () => void {
  const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const rec = new R();
  rec.lang = "ru-RU";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  let said = "";
  let error: string | null = null;
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    clearTimeout(guard);
    if (said && !error) onText(said);
    onEnd(said ? null : error ?? "Ничего не услышал. Попробуйте ещё раз.");
  };
  // The browser may forget to say that it stopped listening: never wait for it forever.
  const giveUp = () => { try { rec.abort(); } catch { /* already stopped */ } finish(); };
  let guard = window.setTimeout(giveUp, 20_000);
  rec.onresult = (e: any) => {
    said = Array.from(e.results as ArrayLike<any>).map((r: any) => r[0]?.transcript ?? "").join(" ").trim();
  };
  rec.onerror = (e: any) => {
    error = e.error === "not-allowed" || e.error === "service-not-allowed"
      ? "Нет доступа к микрофону или распознаванию речи. Разрешите его в настройках — или опишите еду текстом (на клавиатуре айфона есть кнопка микрофона)."
      : e.error === "no-speech" ? "Ничего не услышал. Попробуйте ещё раз." : "Распознавание речи не сработало. Опишите еду текстом.";
  };
  rec.onend = finish;
  try { rec.start(); } catch { error = "Распознавание речи не сработало. Опишите еду текстом."; finish(); }
  return () => {
    if (over) return;
    clearTimeout(guard);
    guard = window.setTimeout(giveUp, 1500);
    try { rec.stop(); } catch { finish(); }
  };
}
