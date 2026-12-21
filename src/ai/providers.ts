// Port of ai/ProviderInfo.kt, ai/AiModels.kt and the AI parts of SettingsRepository.kt.
export type AiProvider = "CLAUDE" | "GEMINI" | "OPENAI" | "DEEPSEEK";
export const PROVIDERS: AiProvider[] = ["CLAUDE", "GEMINI", "OPENAI", "DEEPSEEK"];

export const parseProvider = (s: string | undefined): AiProvider => (PROVIDERS.includes(s as AiProvider) ? (s as AiProvider) : "CLAUDE");

export const TITLE: Record<AiProvider, string> = { CLAUDE: "Claude", GEMINI: "Gemini", OPENAI: "ChatGPT", DEEPSEEK: "DeepSeek" };

export const BADGE: Record<AiProvider, string> = { CLAUDE: "лучше · платный", GEMINI: "бесплатный", OPENAI: "платный", DEEPSEEK: "самый дешёвый" };

export const DESCRIPTION: Record<AiProvider, string> = {
  CLAUDE: "Умнее и точнее: лучше составляет планы тренировок и считает еду. Оплата по факту с вашего баланса Anthropic — обычно $2–5 в месяц при ежедневном использовании. Нужна банковская карта.",
  GEMINI: "Чуть проще, но бесплатный: есть дневной лимит запросов. В России Gemini не работает — нужен VPN. На бесплатном тарифе Google может использовать ваши запросы (анкету, вес, питание) для улучшения своих моделей.",
  OPENAI: "ИИ от OpenAI (тот же, что в ChatGPT). Платный: оплата по факту с баланса OpenAI — обычно $1–5 в месяц, зависит от модели. Подписка ChatGPT Plus сюда не подходит — нужен отдельный баланс API. В России не работает без VPN, российские карты не принимаются.",
  DEEPSEEK: "Китайский ИИ, самый дешёвый из платных: обычно меньше $1 в месяц. Оплата с баланса DeepSeek. Серверы находятся в Китае — анкета, вес и питание обрабатываются там. Фото еды читает только модель Flash.",
};

export const PLACEHOLDER: Record<AiProvider, string> = { CLAUDE: "sk-ant-…", GEMINI: "AIza…", OPENAI: "sk-proj-…", DEEPSEEK: "sk-…" };

export const SITE: Record<AiProvider, [string, string]> = {
  CLAUDE: ["console.anthropic.com", "https://console.anthropic.com/settings/keys"],
  GEMINI: ["aistudio.google.com", "https://aistudio.google.com/apikey"],
  OPENAI: ["platform.openai.com", "https://platform.openai.com/api-keys"],
  DEEPSEEK: ["platform.deepseek.com", "https://platform.deepseek.com/api_keys"],
};

export const guideTitle = (p: AiProvider) => (p === "GEMINI" ? "Как получить ключ Gemini (бесплатно)" : `Как получить ключ ${TITLE[p]}`);

export const GUIDE: Record<AiProvider, string[]> = {
  CLAUDE: [
    "Откройте console.anthropic.com и войдите или зарегистрируйтесь.",
    "Раздел «Billing» («Оплата»): привяжите карту и пополните баланс (от $5).",
    "Раздел «API Keys» («Ключи API») → «Create Key» («Создать ключ»), введите любое имя.",
    "Скопируйте ключ — он начинается с sk-ant- и показывается только один раз. Вставьте его в поле ниже.",
  ],
  GEMINI: [
    "Откройте aistudio.google.com и войдите через Google-аккаунт (в России — с включённым VPN).",
    "Нажмите «Get API key» («Получить ключ») → «Create API key» («Создать ключ»).",
    "Скопируйте ключ (начинается с AIza) и вставьте его в поле ниже.",
  ],
  OPENAI: [
    "Откройте platform.openai.com и войдите или зарегистрируйтесь («Sign up» — «Зарегистрироваться»). Это не то же самое, что подписка ChatGPT.",
    "Настройки → «Billing» («Оплата») → «Add payment details» («Добавить способ оплаты»), затем пополните баланс («Add to credit balance» — «Пополнить баланс»), от $5.",
    "Откройте раздел «API keys» («Ключи API») → «Create new secret key» («Создать новый секретный ключ»), введите любое имя → «Create secret key» («Создать»).",
    "Сразу скопируйте ключ («Copy» — «Копировать»): он начинается с sk- и больше не покажется. Вставьте его в поле ниже.",
  ],
  DEEPSEEK: [
    "Откройте platform.deepseek.com и зарегистрируйтесь («Sign up» — «Зарегистрироваться») по почте или через Google.",
    "Нажмите «Top up» («Пополнить») и пополните баланс — хватит $2, этого обычно надолго.",
    "Откройте «API keys» («Ключи API») → «Create new API key» («Создать ключ»), введите любое имя → «Create» («Создать»).",
    "Сразу скопируйте ключ («Copy» — «Копировать»): он начинается с sk- и больше не покажется. Вставьте его в поле ниже.",
  ],
};

/** Catches a key pasted for the wrong service before any network call. null = looks fine. */
export function keyFormatError(p: AiProvider, key: string): string | null {
  const k = key.trim();
  if (!k) return "Вставьте ключ";
  switch (p) {
    case "CLAUDE":
      return k.startsWith("sk-ant-") ? null : "Ключ Claude должен начинаться с «sk-ant-». Скопируйте его целиком.";
    case "GEMINI":
      if (k.startsWith("sk-ant-")) return "Это ключ Claude, а выбран Gemini. Ключ Gemini берётся на aistudio.google.com.";
      if (k.startsWith("sk-")) return "Это ключ ChatGPT или DeepSeek, а выбран Gemini. Ключ Gemini начинается с «AIza».";
      return null;
    case "OPENAI":
      if (k.startsWith("sk-ant-")) return "Это ключ Claude, а выбран ChatGPT. Ключ ChatGPT берётся на platform.openai.com.";
      if (k.startsWith("AIza")) return "Это ключ Gemini, а выбран ChatGPT. Ключ ChatGPT начинается с «sk-».";
      if (!k.startsWith("sk-")) return "Ключ ChatGPT должен начинаться с «sk-» (обычно «sk-proj-»). Скопируйте его целиком.";
      return null;
    case "DEEPSEEK":
      if (k.startsWith("sk-ant-")) return "Это ключ Claude, а выбран DeepSeek. Ключ DeepSeek берётся на platform.deepseek.com.";
      if (k.startsWith("sk-proj-") || k.startsWith("sk-svcacct-")) return "Это ключ ChatGPT, а выбран DeepSeek. Ключ DeepSeek берётся на platform.deepseek.com.";
      if (k.startsWith("AIza")) return "Это ключ Gemini, а выбран DeepSeek. Ключ DeepSeek начинается с «sk-».";
      if (!k.startsWith("sk-")) return "Ключ DeepSeek должен начинаться с «sk-». Скопируйте его целиком.";
      return null;
  }
}

// ---- tasks and models (AiModels.kt)
export type Effort = "LOW" | "MEDIUM" | "HIGH";
export type AiTask = "ANALYSIS" | "PLAN" | "CORRECTION" | "FOOD_TEXT" | "FOOD_PHOTO" | "NUTRITION_REVIEW" | "MATCH" | "ADVICE";

export interface ClaudeModel { id: string; title: string; supportsFallback: boolean }
export const CLAUDE_MODELS: Record<"OPUS" | "SONNET" | "HAIKU", ClaudeModel> = {
  OPUS: { id: "claude-opus-5-5", title: "Claude Opus 5.5", supportsFallback: true },
  SONNET: { id: "claude-sonnet-5-5", title: "Claude Sonnet 5.5", supportsFallback: true },
  HAIKU: { id: "claude-haiku-5-5", title: "Claude Haiku 5.5", supportsFallback: false },
};

export const TASKS: Record<AiTask, { title: string; model: keyof typeof CLAUDE_MODELS; effort: Effort }> = {
  ANALYSIS: { title: "Анализ анкеты и нормы", model: "OPUS", effort: "MEDIUM" },
  PLAN: { title: "Создание плана тренировок", model: "OPUS", effort: "MEDIUM" },
  CORRECTION: { title: "Недельная корректировка", model: "OPUS", effort: "HIGH" },
  FOOD_TEXT: { title: "Подсчёт еды по описанию", model: "HAIKU", effort: "LOW" },
  FOOD_PHOTO: { title: "Подсчёт еды по фото", model: "HAIKU", effort: "LOW" },
  NUTRITION_REVIEW: { title: "Разбор питания и советы", model: "HAIKU", effort: "LOW" },
  MATCH: { title: "Подбор картинок к упражнениям", model: "HAIKU", effort: "LOW" },
  ADVICE: { title: "Разбор с ИИ: советы и мотивация", model: "SONNET", effort: "MEDIUM" },
};

export const heavy = (t: AiTask) => t === "ANALYSIS" || t === "PLAN" || t === "CORRECTION" || t === "ADVICE";

/** Thinking level names as in AiLevel (api names go to the providers). */
export type AiLevel = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "MAX";
export const LEVEL_API: Record<AiLevel, string> = { NONE: "none", LOW: "low", MEDIUM: "medium", HIGH: "high", MAX: "max" };
export const parseLevel = (s: string | undefined): AiLevel | null =>
  s && ["NONE", "LOW", "MEDIUM", "HIGH", "MAX"].includes(s) ? (s as AiLevel) : null;
