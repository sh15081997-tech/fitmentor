// The four AI services, called straight from the browser with the user's own key.
// Claude goes through the official SDK; Gemini, ChatGPT and DeepSeek through their REST APIs
// (the same requests, retries and error texts as ClaudeService / GeminiService / CompatService on Android).
import type AnthropicType from "@anthropic-ai/sdk";
import { getKey } from "./keys";
import { CLAUDE_MODELS, LEVEL_API, TASKS, TITLE, heavy, parseLevel, type AiLevel, type AiProvider, type AiTask } from "./providers";

export class AiError extends Error {}

export interface AiReply { text: string; model: string }

export interface AiSettings { provider: AiProvider; prefs: Record<string, string> }

const noKey = (p: AiProvider) => new AiError(p === "CLAUDE" ? "Ключ API не задан. Добавьте его в разделе «Профиль → ИИ»." : `Ключ ${TITLE[p]} не задан. Добавьте его в разделе «Профиль → ИИ».`);

/**
 * One request; with [schema] the answer is a JSON document; [images] = JPEG photos (base64) sent with the text.
 * [onProgress] gets the number of characters received so far (Claude streams; the others answer at once).
 * [onText] gets the whole text received so far: with it every service streams the answer as it is written.
 */
export async function ask(
  s: AiSettings, task: AiTask, system: string, user: string, schema?: object, maxTokens = 16_000, images: string[] = [],
  onProgress?: (chars: number) => void, onText?: (soFar: string) => void,
): Promise<AiReply> {
  const key = await getKey(s.provider);
  if (!key) throw noKey(s.provider);
  switch (s.provider) {
    case "CLAUDE": return askClaude(key, s.prefs, task, system, user, schema, maxTokens, images, onProgress, onText);
    case "GEMINI": return askGemini(key, s.prefs, task, system, user, schema, maxTokens, images, onText);
    default: return askCompat(s.provider, key, s.prefs, task, system, user, schema, maxTokens, images, onText);
  }
}

const noPhotos = (model: string) =>
  `Модель «${model}» не читает фото. Выберите в настройках ИИ другую модель для «${TASKS.FOOD_PHOTO.title}» или другой ИИ.`;

/** Free check of a key (lists models); throws AiError with a clear message. */
export async function verifyKey(p: AiProvider, key: string): Promise<void> {
  const k = key.trim();
  if (p === "CLAUDE") {
    try {
      await (await claudeClient(k)).models.retrieve(CLAUDE_MODELS.HAIKU.id);
    } catch (e) {
      throw new AiError(claudeError(e));
    }
    return;
  }
  if (p === "GEMINI") {
    await geminiModels(k);
    return;
  }
  await compatModels(p, k);
}

// ---------------------------------------------------------------- Claude

// The SDK is loaded only when Claude is actually used (keeps the first load of the app small).
let Anthropic: typeof AnthropicType;
async function claudeClient(key: string) {
  if (!Anthropic) Anthropic = (await import("@anthropic-ai/sdk")).default;
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

function claudeError(e: unknown): string {
  if (e instanceof AiError) return e.message;
  if (!Anthropic) return `Ошибка: ${(e as Error)?.message ?? e}`;
  if (e instanceof Anthropic.AuthenticationError) return "Ключ API неверный или отозван. Проверьте его в настройках.";
  if (e instanceof Anthropic.PermissionDeniedError) return "У этого ключа нет доступа к выбранной модели.";
  if (e instanceof Anthropic.RateLimitError) return "Слишком много запросов подряд. Подождите минуту и попробуйте снова.";
  if (e instanceof Anthropic.BadRequestError) {
    return /credit/i.test(e.message) ? "На балансе Anthropic закончились деньги. Пополните его на console.anthropic.com." : `Запрос отклонён: ${e.message}`;
  }
  if (e instanceof Anthropic.APIConnectionError) return "Нет соединения с интернетом или сервер не отвечает.";
  if (e instanceof Anthropic.APIError) {
    return (e.status ?? 0) >= 500 ? "Серверы Claude сейчас перегружены. Попробуйте чуть позже." : `Ошибка Claude (${e.status}): ${e.message}`;
  }
  return `Ошибка: ${(e as Error)?.message ?? e}`;
}

async function askClaude(
  key: string, prefs: Record<string, string>, task: AiTask, system: string, user: string, schema: object | undefined, maxTokens: number, images: string[],
  onProgress?: (chars: number) => void, onText?: (soFar: string) => void,
): Promise<AiReply> {
  const model = CLAUDE_MODELS[(prefs[`model_${task}`] as keyof typeof CLAUDE_MODELS) ?? ""] ?? CLAUDE_MODELS[TASKS[task].model];
  const lvl = parseLevel(prefs[`level_CLAUDE_${task}`]);
  const effort = (lvl === "LOW" || lvl === "MEDIUM" || lvl === "HIGH" ? lvl : TASKS[task].effort).toLowerCase() as "low" | "medium" | "high";
  let c: AnthropicType;
  try {
    c = await claudeClient(key);
  } catch {
    throw new AiError("Не получилось загрузить модуль Claude. Проверьте интернет и попробуйте ещё раз.");
  }

  const send = (withFallback: boolean) => {
    const stream = c.beta.messages
      .stream({
        model: model.id,
        max_tokens: maxTokens,
        system,
        messages: [{
          role: "user",
          content: images.length
            ? [...images.map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })), { type: "text" as const, text: user }]
            : user,
        }],
        output_config: { effort, ...(schema ? { format: { type: "json_schema" as const, schema: schema as Record<string, unknown> } } : {}) },
        // If the model declines, the server retries on a suitable fallback model.
        ...(withFallback && model.supportsFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      });
    if (onProgress || onText) {
      let soFar = "";
      stream.on("text", (delta: string) => { soFar += delta; onProgress?.(soFar.length); onText?.(soFar); });
    }
    return stream.finalMessage();
  };

  let message;
  try {
    try {
      message = await send(true);
    } catch (e) {
      // Retry once without the fallback option in case this account can't use it.
      if (e instanceof Anthropic.BadRequestError && model.supportsFallback) message = await send(false);
      else throw e;
    }
  } catch (e) {
    throw new AiError(claudeError(e));
  }
  if (message.stop_reason === "refusal") throw new AiError("ИИ отказался отвечать на этот запрос. Попробуйте переформулировать.");
  if (message.stop_reason === "max_tokens") throw new AiError("Ответ ИИ оказался слишком длинным и оборвался. Попробуйте ещё раз.");
  const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  if (!text.trim()) throw new AiError("ИИ вернул пустой ответ. Попробуйте ещё раз.");
  return { text, model: message.model };
}

// ---------------------------------------------------------------- shared HTTP

async function http(url: string, init: RequestInit, offline: string): Promise<{ code: number; body: string }> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new AiError(offline);
  }
  return { code: r.status, body: await r.text() };
}

/**
 * Splits server-sent events: feeds every complete `data:` line (parsed JSON) to [onData] and returns the
 * unfinished rest of the buffer. «[DONE]» and lines that are not JSON are skipped.
 */
export function feedSse(buf: string, onData: (o: any) => void): string {
  let i: number;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).replace(/\r$/, "");
    buf = buf.slice(i + 1);
    if (!line.startsWith("data:")) continue;
    const d = line.slice(5).trim();
    if (!d || d === "[DONE]") continue;
    let o: unknown;
    try { o = JSON.parse(d); } catch { continue; }
    onData(o);
  }
  return buf;
}

/** Like [http], but a successful answer is read as a stream of events (body is then empty). */
async function httpSse(url: string, init: RequestInit, offline: string, onData: (o: any) => void): Promise<{ code: number; body: string }> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new AiError(offline);
  }
  if (r.status < 200 || r.status > 299 || !r.body) return { code: r.status, body: await r.text() };
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf = feedSse(buf + dec.decode(value, { stream: true }), onData);
    }
    feedSse(buf + "\n", onData);
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(offline);
  }
  return { code: r.status, body: "" };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function errOf(body: string): Record<string, unknown> | null {
  try {
    const e = JSON.parse(body)?.error;
    return e && typeof e === "object" ? e : null;
  } catch {
    return null;
  }
}

const errMessage = (body: string) => String(errOf(body)?.message ?? body.slice(0, 300));

/** Pulls the JSON object out of a reply (tolerates stray text or ``` fences around it). */
export function extractJson(text: string): string {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AiError("В ответе ИИ нет JSON");
  return text.slice(start, end + 1);
}

// ---------------------------------------------------------------- Gemini

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_DEFAULT = "gemini-3.5-flash-lite";
const GOOGLE_OFFLINE = "Нет соединения с интернетом или сервер Google не отвечает.";
const NOT_TEXT = ["embedding", "tts", "image", "imagen", "veo", "live", "audio", "aqa", "robotics", "computer-use", "native", "lyria", "learnlm"];

export interface GeminiModel { id: string; displayName: string; outputTokenLimit: number }
let geminiCache: GeminiModel[] | null = null;

async function geminiModels(key: string): Promise<GeminiModel[]> {
  const all: GeminiModel[] = [];
  let page: string | null = null;
  for (let i = 0; i < 10; i++) {
    const url = `${GEMINI}/models?pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`;
    const r = await http(url, { headers: { "x-goog-api-key": key } }, GOOGLE_OFFLINE);
    if (r.code < 200 || r.code > 299) throw geminiError(r.code, r.body, null);
    const root = JSON.parse(r.body);
    for (const o of root.models ?? []) {
      if (o.supportedGenerationMethods && !o.supportedGenerationMethods.includes("generateContent")) continue;
      const id = String(o.name ?? "").replace(/^models\//, "");
      if (id.startsWith("gemini") && !NOT_TEXT.some((n) => id.includes(n))) {
        all.push({ id, displayName: o.displayName ?? "", outputTokenLimit: o.outputTokenLimit ?? 0 });
      }
    }
    page = root.nextPageToken ?? null;
    if (!page) break;
  }
  geminiCache = all;
  return all;
}

function geminiVersion(id: string): number {
  const nums = (id.split("-0")[0].split("-preview")[0].match(/\d+/g) ?? []).slice(0, 2).map(Number);
  return (nums[0] ?? 0) * 100 + (nums[1] ?? 0);
}

export function chooseGemini(ids: string[]): string {
  if (ids.length === 0 || ids.includes(GEMINI_DEFAULT)) return GEMINI_DEFAULT;
  const preview = (id: string) => id.includes("preview") || id.includes("exp");
  const lite = ids.filter((i) => i.includes("flash-lite"));
  const pool = lite.filter((i) => !preview(i)).length ? lite.filter((i) => !preview(i)) : lite;
  return pool.sort((a, b) => geminiVersion(b) - geminiVersion(a))[0] ?? ids[0];
}

function geminiError(code: number, body: string, model: string | null): AiError {
  const e = errOf(body);
  const c = String(e?.code ?? "").toLowerCase();
  const status = String(e?.status ?? "");
  const m = errMessage(body).toLowerCase();
  if (m.includes("location is not supported") || m.includes("not supported in your country") || (m.includes("region") && status === "FAILED_PRECONDITION")) {
    return new AiError("Gemini недоступен в вашей стране (например, в России). Включите VPN с сервером в другой стране и повторите.");
  }
  if (m.includes("leaked")) return new AiError("Google заблокировал этот ключ как утёкший. Создайте новый ключ на aistudio.google.com и введите его в Настройках.");
  if (code === 401 || m.includes("api key not valid") || m.includes("api_key_invalid") || m.includes("api key expired")) {
    return new AiError("Ключ Gemini неверный или устарел. Проверьте его в Настройках (создать новый: aistudio.google.com → Get API key).");
  }
  if (code === 404 || status === "NOT_FOUND") {
    return new AiError(model ? `Модель Gemini «${model}» больше недоступна. Выберите другую в Настройках.` : `Google не нашёл запрошенный ресурс: ${errMessage(body)}`);
  }
  if (code === 429 || status === "RESOURCE_EXHAUSTED") {
    return new AiError(m.includes("perday") || m.includes("per day") || m.includes("daily")
      ? `Дневной лимит бесплатных запросов Gemini${model ? ` для «${model}»` : ""} исчерпан. Попробуйте завтра или выберите другую модель в Настройках.`
      : "Слишком много запросов к Gemini подряд (лимит бесплатного тарифа). Подождите минуту и попробуйте снова. Если не поможет — дневной лимит исчерпан, попробуйте завтра.");
  }
  if (code === 403 || status === "PERMISSION_DENIED") return new AiError(`У этого ключа нет доступа к Gemini${model ? ` («${model}»)` : ""}. Проверьте ключ в Google AI Studio.`);
  if (code === 402 || c === "payment_required" || (status === "FAILED_PRECONDITION" && m.includes("billing"))) {
    return new AiError("Эта модель Gemini платная. Выберите бесплатную (например, Flash-Lite) в Настройках.");
  }
  if (code >= 500) return new AiError("Серверы Gemini сейчас перегружены. Попробуйте чуть позже.");
  return new AiError(`Ошибка Gemini (${code}): ${errMessage(body)}`);
}

const GEMINI_REFUSALS = ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT"];

async function askGemini(
  key: string, prefs: Record<string, string>, task: AiTask, system: string, user: string, schema: object | undefined, maxTokens: number, images: string[],
  onText?: (soFar: string) => void,
): Promise<AiReply> {
  let model = prefs[`gmodel_${task}`];
  if (!model) {
    const list = geminiCache ?? (await geminiModels(key).catch(() => []));
    model = chooseGemini(list.map((m) => m.id));
  }
  const limit = geminiCache?.find((m) => m.id === model)?.outputTokenLimit;
  const maxOut = limit && limit > 0 ? Math.min(maxTokens, limit) : maxTokens;
  let level: string | null = parseLevel(prefs[`level_GEMINI_${task}`]) ? LEVEL_API[parseLevel(prefs[`level_GEMINI_${task}`])!] : null;

  const body = (withSchema: boolean) => JSON.stringify({
    systemInstruction: { parts: [{ text: schema && !withSchema ? `${system}\n\nОтвет — строго один JSON-объект по этой JSON Schema, без пояснений:\n${JSON.stringify(schema)}` : system }] },
    contents: [{ role: "user", parts: [...images.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } })), { text: user }] }],
    generationConfig: {
      maxOutputTokens: maxOut,
      ...(schema ? { responseMimeType: "application/json", ...(withSchema ? { responseJsonSchema: schema } : {}) } : {}),
      ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
    },
  });
  // Streamed answer, collected chunk by chunk (thought parts are skipped).
  let acc = { text: "", finish: undefined as string | undefined, block: undefined as string | undefined };
  const onChunk = (o: any) => {
    if (o.error) throw geminiError(Number(o.error.code) || 500, JSON.stringify(o), model);
    if (o.promptFeedback?.blockReason) acc.block = o.promptFeedback.blockReason;
    const cand = o.candidates?.[0];
    const piece = (cand?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
    if (cand?.finishReason) acc.finish = cand.finishReason;
    if (piece) { acc.text += piece; onText!(acc.text); }
  };
  const send = async (withSchema: boolean) => {
    for (let attempt = 0; ; attempt++) {
      acc = { text: "", finish: undefined, block: undefined };
      const init = { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: body(withSchema) };
      const r = onText
        ? await httpSse(`${GEMINI}/models/${model}:streamGenerateContent?alt=sse`, init, GOOGLE_OFFLINE, onChunk)
        : await http(`${GEMINI}/models/${model}:generateContent`, init, GOOGLE_OFFLINE);
      if ((r.code === 500 || r.code === 503) && attempt < 1) { await sleep(2000); continue; }
      return r;
    }
  };

  let r = await send(!!schema);
  if (r.code === 400 && level && errMessage(r.body).toLowerCase().includes("thinking")) { level = null; r = await send(!!schema); }
  if (r.code === 400 && schema && ["schema", "responsejsonschema", "response_json_schema", "unknown name", "too many states", "nesting"].some((w) => errMessage(r.body).toLowerCase().includes(w))) {
    r = await send(false);
  }
  if (r.code < 200 || r.code > 299) throw geminiError(r.code, r.body, model);

  let block: string | undefined, finish: string | undefined, text: string;
  if (onText) {
    ({ block, finish, text } = acc);
  } else {
    const o = JSON.parse(r.body);
    block = o.promptFeedback?.blockReason;
    const cand = o.candidates?.[0];
    finish = cand?.finishReason;
    text = (cand?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
  }
  if (block) throw new AiError(`Gemini отказался отвечать на этот запрос (${block}). Попробуйте переформулировать.`);
  if (finish === "MAX_TOKENS") throw new AiError("Ответ Gemini оказался слишком длинным и оборвался. Попробуйте ещё раз или выберите модель посильнее.");
  if (finish && GEMINI_REFUSALS.includes(finish)) throw new AiError(`Gemini отказался отвечать (${finish}). Попробуйте переформулировать.`);
  if (!text.trim()) throw new AiError("Gemini вернул пустой ответ. Попробуйте ещё раз.");
  return { text, model };
}

// ---------------------------------------------------------------- ChatGPT and DeepSeek (OpenAI-style API)

const BASE: Record<"OPENAI" | "DEEPSEEK", string> = { OPENAI: "https://api.openai.com/v1", DEEPSEEK: "https://api.deepseek.com" };
const OPENAI_SKIP = ["audio", "realtime", "tts", "transcribe", "whisper", "image", "dall", "embedding", "moderation", "search",
  "codex", "cyber", "rosalind", "instruct", "babbage", "davinci", "computer", "deep-research", "-pro", "oss", "sora"];
const DATED = /\d{4}-\d{2}-\d{2}|-\d{4}$/;

export interface CompatModel { id: string; created: number; vision: boolean | null }
const compatCache: Partial<Record<AiProvider, CompatModel[]>> = {};

export const isOpenAiChat = (id: string) =>
  (id.startsWith("gpt-") || /^o\d/.test(id) || id === "chat-latest") && !OPENAI_SKIP.some((s) => id.includes(s)) && !DATED.test(id) && !id.startsWith("gpt-3.5");

/** gpt-6.2-sol → 602; deepseek-v4-pro → 400. */
export function compatVersion(id: string): number {
  const m = id.replace(/^deepseek-v/, "").replace(/^gpt-/, "").replace(/^o/, "").match(/(\d+)(?:\.(\d+))?/);
  return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : 0;
}

const site = (p: AiProvider) => (p === "OPENAI" ? "platform.openai.com" : "platform.deepseek.com");

function compatError(p: AiProvider, code: number, body: string, model: string | null): AiError {
  const e = errOf(body);
  const c = String(e?.code ?? "").toLowerCase();
  const type = String(e?.type ?? "").toLowerCase();
  const m = errMessage(body).toLowerCase();
  const name = TITLE[p];
  const moneyCodes = ["insufficient_quota", "credit_balance_exhausted", "billing_hard_limit_reached", "insufficient_balance"];
  const money = code === 402 || moneyCodes.includes(c) || moneyCodes.includes(type) || c.includes("spend_limit") || c.includes("usage_limit") ||
    m.includes("insufficient balance") || m.includes("exceeded your current quota");
  if (c === "unsupported_country_region_territory" || m.includes("country, region, or territory") || (code === 403 && (m.includes("country") || m.includes("region")))) {
    return new AiError(`${name} недоступен в вашей стране (например, в России). Включите VPN с сервером в другой стране и повторите.`);
  }
  if (code === 401 || c === "invalid_api_key" || m.includes("incorrect api key") || m.includes("authentication")) {
    return new AiError(`Ключ ${name} неверный или отозван. Проверьте его в Настройках (новый ключ: ${site(p)}).`);
  }
  if (money) return new AiError(`На балансе ${name} закончились деньги или достигнут лимит расходов. Пополните баланс на ${site(p)}.`);
  if (code === 404 || c === "model_not_found" || (m.includes("model") && (m.includes("not exist") || m.includes("not found")))) {
    return new AiError(model ? `Модель «${model}» больше недоступна у ${name}. Выберите другую в Настройках.` : `${name} не нашёл запрошенный ресурс: ${errMessage(body)}`);
  }
  if (code === 429) return new AiError(`Слишком много запросов к ${name} подряд. Подождите минуту и попробуйте снова.`);
  if (code === 403) return new AiError(`У этого ключа нет доступа к модели${model ? ` «${model}»` : ""}. Выберите другую в Настройках.`);
  if (code >= 500) return new AiError(`Серверы ${name} сейчас перегружены. Попробуйте чуть позже.`);
  return new AiError(`Ошибка ${name} (${code}): ${errMessage(body)}`);
}

async function compatModels(p: AiProvider, key: string): Promise<CompatModel[]> {
  const base = BASE[p as "OPENAI" | "DEEPSEEK"];
  const r = await http(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } }, `Нет соединения с интернетом или сервер ${TITLE[p]} не отвечает.`);
  if (r.code < 200 || r.code > 299) throw compatError(p, r.code, r.body, null);
  const data: any[] = JSON.parse(r.body).data ?? [];
  const list: CompatModel[] = data.filter((o) => o?.id).map((o) => ({
    id: String(o.id), created: Number(o.created ?? 0), vision: Array.isArray(o.input_modalities) ? o.input_modalities.includes("image") : null,
  }));
  const chat = list.filter((m) => (p === "OPENAI" ? isOpenAiChat(m.id) : m.id.startsWith("deepseek")));
  const seen = new Set<string>();
  const out = chat.filter((m) => !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => compatVersion(b.id) - compatVersion(a.id) || b.created - a.created || a.id.localeCompare(b.id));
  compatCache[p] = out;
  return out;
}

const tier = (id: string) => id.match(/^gpt-[\d.]+-?([a-z]+)?$/)?.[1] ?? "";

/** «Авто»: ChatGPT heavy → …-sol, light → …-luna; DeepSeek heavy → Pro, light → Flash. */
export function chooseCompat(p: AiProvider, task: AiTask, list: CompatModel[]): string {
  const photo = task === "FOOD_PHOTO";
  const pool = list.filter((m) => !photo || m.vision !== false);
  const newest = (xs: CompatModel[]) => xs.slice().sort((a, b) => compatVersion(b.id) - compatVersion(a.id))[0];
  if (p === "OPENAI") {
    const gpt = pool.filter((m) => m.id.startsWith("gpt-") && !m.id.includes("chat-latest"));
    const tiers = heavy(task) ? ["sol", "", "astra", "terra", "mini"] : ["luna", "mini", "terra", "nano", "sol", ""];
    for (const t of tiers) {
      const hit = newest(gpt.filter((m) => tier(m.id) === t));
      if (hit) return hit.id;
    }
    return pool[0]?.id ?? (heavy(task) ? "gpt-6.2-sol" : "gpt-6-luna");
  }
  const legacy = ["deepseek-chat", "deepseek-reasoner", "deepseek-v4-flash", "deepseek-v4-flash-vision-exp"];
  const freshAll = pool.filter((m) => !legacy.includes(m.id));
  const fresh = freshAll.length ? freshAll : pool;
  const pro = newest(fresh.filter((m) => m.id.includes("pro")));
  const flash = fresh.find((m) => m.id === "deepseek-flash") ?? newest(fresh.filter((m) => m.id.includes("flash")));
  const pick = heavy(task) && !photo ? pro ?? flash : flash ?? pro;
  return pick?.id ?? fresh[0]?.id ?? "deepseek-flash";
}

function autoLevel(p: AiProvider, task: AiTask): AiLevel | null {
  const e = TASKS[task].effort;
  if (p === "OPENAI") return e;
  if (p === "DEEPSEEK") return e === "LOW" ? "LOW" : "HIGH";
  return null;
}

async function askCompat(
  p: AiProvider, key: string, prefs: Record<string, string>, task: AiTask, system: string, user: string, schema: object | undefined, maxTokens: number, images: string[],
  onText?: (soFar: string) => void,
): Promise<AiReply> {
  const name = TITLE[p];
  const base = BASE[p as "OPENAI" | "DEEPSEEK"];
  const offline = `Нет соединения с интернетом или сервер ${name} не отвечает.`;
  let model = prefs[`cmodel_${p}_${task}`];
  if (!model) model = chooseCompat(p, task, compatCache[p] ?? (await compatModels(p, key).catch(() => [])));
  if (images.length && compatCache[p]?.find((m) => m.id === model)?.vision === false) throw new AiError(noPhotos(model));
  let level: AiLevel | null = parseLevel(prefs[`level_${p}_${task}`]) ?? autoLevel(p, task);
  let mode: "NONE" | "SCHEMA" | "OBJECT" = !schema ? "NONE" : p === "OPENAI" ? "SCHEMA" : "OBJECT";

  const body = () => {
    const sys = schema && mode === "OBJECT"
      ? `${system}\n\nОтвет — строго один JSON-объект (json) по этой JSON Schema, без пояснений и без markdown:\n${JSON.stringify(schema)}`
      : system;
    // Thinking tokens count toward the limit — leave room for them.
    const limit = level && level !== "NONE" ? maxTokens + 16_000 : maxTokens;
    return JSON.stringify({
      model,
      messages: [
        { role: "system", content: sys },
        {
          role: "user",
          content: images.length
            ? [{ type: "text", text: user }, ...images.map((data) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${data}` } }))]
            : user,
        },
      ],
      ...(p === "OPENAI" ? { max_completion_tokens: Math.min(limit, 128_000) } : { max_tokens: Math.min(limit, 384_000) }),
      ...(level ? { reasoning_effort: LEVEL_API[level] } : {}),
      ...(mode === "SCHEMA" ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: false, schema } } } : {}),
      ...(mode === "OBJECT" ? { response_format: { type: "json_object" } } : {}),
      ...(onText ? { stream: true } : {}),
    });
  };
  // Streamed answer: text pieces arrive in choices[0].delta.
  let acc = { text: "", finish: undefined as string | undefined, refusal: undefined as string | undefined };
  const onChunk = (o: any) => {
    if (o.error) throw compatError(p, Number(o.error.code) || 500, JSON.stringify(o), model);
    const ch = o.choices?.[0];
    if (ch?.finish_reason) acc.finish = ch.finish_reason;
    if (ch?.delta?.refusal) acc.refusal = (acc.refusal ?? "") + ch.delta.refusal;
    if (ch?.delta?.content) { acc.text += ch.delta.content; onText!(acc.text); }
  };
  const send = async () => {
    for (let attempt = 0; ; attempt++) {
      acc = { text: "", finish: undefined, refusal: undefined };
      const init = { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: body() };
      const r = onText ? await httpSse(`${base}/chat/completions`, init, offline, onChunk) : await http(`${base}/chat/completions`, init, offline);
      if ([500, 502, 503].includes(r.code) && attempt < 1) { await sleep(2000); continue; }
      return r;
    }
  };
  const parse = (b: string) => {
    if (onText) return { ...acc };
    const o = JSON.parse(b);
    const ch = o.choices?.[0];
    return { text: String(ch?.message?.content ?? ""), finish: ch?.finish_reason as string | undefined, refusal: ch?.message?.refusal as string | undefined };
  };

  let r = await send();
  // Older / special models may not accept the thinking level or the schema → retry without them.
  for (let i = 0; i < 2; i++) {
    if (r.code !== 400 && r.code !== 422) break;
    const m = errMessage(r.body).toLowerCase();
    if (level && (m.includes("reasoning") || m.includes("effort"))) { level = null; r = await send(); }
    else if (mode === "SCHEMA" && (m.includes("response_format") || m.includes("json_schema") || m.includes("schema"))) { mode = "OBJECT"; r = await send(); }
    else break;
  }
  if (images.length && (r.code === 400 || r.code === 422) && /image|vision|multimodal/.test(errMessage(r.body).toLowerCase())) throw new AiError(noPhotos(model));
  if (r.code < 200 || r.code > 299) throw compatError(p, r.code, r.body, model);
  let res = parse(r.body);
  // DeepSeek's JSON mode may return blank content when the JSON went wrong — one more try.
  if (!res.text.trim() && schema && res.finish === "stop") {
    r = await send();
    if (r.code < 200 || r.code > 299) throw compatError(p, r.code, r.body, model);
    res = parse(r.body);
  }
  if (res.refusal) throw new AiError(`${name} отказался отвечать на этот запрос. Попробуйте переформулировать.`);
  if (res.finish === "length") throw new AiError(`Ответ ${name} оказался слишком длинным и оборвался. Попробуйте ещё раз или выберите уровень размышлений пониже.`);
  if (res.finish === "content_filter") throw new AiError(`${name} отказался отвечать (фильтр содержания). Попробуйте переформулировать.`);
  if (!res.text.trim()) throw new AiError(`${name} вернул пустой ответ. Попробуйте ещё раз.`);
  return { text: res.text, model };
}
