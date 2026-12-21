// Signals during a workout (ui/Feedback.kt): a soft two-note chime and a short vibration, plus keeping
// the screen on. iPhone has no vibration in the browser, and sound plays only after the first tap.

const RATE = 44_100;
type Ctx = AudioContext;
let ctx: Ctx | null = null;
const buffers = new Map<number, AudioBuffer>();

/** The same samples as Feedback.chime: E6 then A6 0.13 s later, quick attack, soft decay, 0.75 s. */
export function chime(sampleRate: number, volume: number): Float32Array {
  const n = Math.round(sampleRate * 0.75);
  const out = new Float32Array(n);
  const notes: [number, number][] = [[0, 1318.5], [0.13, 1760]];
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let v = 0;
    for (const [start, f] of notes) {
      const u = t - start;
      if (u < 0) continue;
      const env = Math.min(1, u / 0.006) * Math.exp(-u * 6.5);
      v += env * (Math.sin(2 * Math.PI * f * u) + 0.18 * Math.sin(2 * Math.PI * 2 * f * u));
    }
    out[i] = Math.max(-1, Math.min(1, v * 0.42 * volume));
  }
  return out;
}

/** Call from a tap: Safari allows sound only after the person touched the page. */
export function unlockAudio() {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      ctx = new C();
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

function play(volume: number) {
  if (!ctx) return;
  try {
    let b = buffers.get(volume);
    if (!b) {
      b = ctx.createBuffer(1, Math.round(RATE * 0.75), RATE);
      b.getChannelData(0).set(chime(RATE, volume));
      buffers.set(volume, b);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(ctx.destination);
    src.start();
  } catch {
    // no sound — the vibration (where there is one) and the screen still show it
  }
}

const buzz = () => navigator.vibrate?.([0, 70, 90, 70]);

/** A timed set, a warm-up or a cool-down is over. */
export function setOver(sound: boolean) {
  if (sound) play(0.55);
  buzz();
}

/** Rest is over: quieter. */
export function restOver(sound: boolean) {
  if (sound) play(0.3);
  buzz();
}

// ---------------------------------------------------------------- screen on

type Lock = { release(): Promise<void> };
let lock: Lock | null = null;
let wanted = false;

async function acquire() {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<Lock> } }).wakeLock;
    if (wanted && wl && !lock) lock = await wl.request("screen");
  } catch {
    lock = null;
  }
}

function onVisible() {
  if (document.visibilityState === "visible") { lock = null; void acquire(); }
}

/** Keeps the screen from going dark during a workout (where the browser allows it). */
export function keepScreenOn(on: boolean) {
  wanted = on;
  if (on) {
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
  } else {
    document.removeEventListener("visibilitychange", onVisible);
    void lock?.release().catch(() => {});
    lock = null;
  }
}
