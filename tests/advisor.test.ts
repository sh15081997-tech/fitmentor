// «Разбор с ИИ»: the data digest, the prompt, cleaning, the streamed answers of every service and favorites.
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADVISOR_ACTIONS, advisorAnswer, advisorDigest, advisorUser, cleanAdvice } from "../src/ai/advisor";
import { feedSse } from "../src/ai/client";
import { setKey } from "../src/ai/keys";
import { epochDay } from "../src/dates";
import { demoBackup } from "../src/demo";
import { addAdvisorFavorite, analysisOf, deleteAdvisorFavorite, getState, importBackup, profileOf } from "../src/store";
import { progressInput } from "../src/ui/progress/input";

const NOW = new Date(2026, 11, 22, 12, 0);

describe("сводка для советника", () => {
  it("анкета, нормы, дни, недели, отчёт, вес и рекорды", async () => {
    await importBackup(demoBackup(NOW));
    const s = getState();
    const today = epochDay(NOW);
    const d = advisorDigest(profileOf(s), analysisOf(s), progressInput(s, today), "MONTH", 14, 5);
    expect(d).toContain("АНКЕТА:");
    expect(d).toMatch(/НОРМЫ В ДЕНЬ: \d+ ккал/);
    expect(d).toContain("ПОСЛЕДНИЕ 14 ДНЕЙ (сегодня — 22 декабря 2026 г.)");
    expect(d).toContain("- 22 дек., вт:");
    expect(d.split("\n").filter((l) => /^- \d+ \S+, (пн|вт|ср|чт|пт|сб|вс):/.test(l))).toHaveLength(14);
    expect(d).toContain("ПО НЕДЕЛЯМ (новые сверху):");
    expect(d.split("\n").filter((l) => l.startsWith("- нед. с ")).length).toBeLessThanOrEqual(5);
    expect(d).toContain("ОТЧЁТ ВО ВКЛАДКЕ «ПРОГРЕСС» за период «Месяц»");
    expect(d).not.toContain("в скобках"); // a month ago there were no records yet
    expect(advisorDigest(profileOf(s), analysisOf(s), progressInput(s, today), "WEEK")).toContain("за период «Неделя» (16 дек., ср — 22 дек., вт), в скобках — предыдущий такой же период:");
    expect(d).toMatch(/ВЕС: старт 86,4 кг \(\d+ \S+\), сейчас 84,3 кг, цель/);
    expect(d).toContain("РЕКОРДЫ: ");
    expect(d).toContain("шаги ");
  });

  it("за всё время без сравнения; без данных — только анкета", async () => {
    const s = getState();
    const d = advisorDigest(profileOf(s), analysisOf(s), progressInput(s, epochDay(NOW)), "ALL");
    expect(d).toContain("за период «Всё время»");
    expect(d).not.toContain("в скобках");
    expect(d).not.toContain("ПО НЕДЕЛЯМ");
    expect(advisorDigest(null, null, null, "MONTH")).toBe("Анкета не заполнена.");
  });

  it("запрос: данные, последние 10 реплик, новое сообщение", () => {
    const history = Array.from({ length: 12 }, (_, i) => ({ fromUser: i % 2 === 0, text: `реплика ${i}` }));
    const u = advisorUser("ДАННЫЕ", history, "Вопрос?");
    expect(u.startsWith("ДАННЫЕ ПОЛЬЗОВАТЕЛЯ:\nДАННЫЕ")).toBe(true);
    expect(u).not.toContain("реплика 1\n");
    expect(u).toContain("Пользователь: реплика 2");
    expect(u).toContain("ФитМентор: реплика 11");
    expect(u.endsWith("НОВОЕ СООБЩЕНИЕ ПОЛЬЗОВАТЕЛЯ:\nВопрос?")).toBe(true);
    expect(ADVISOR_ACTIONS.map((a) => a.title)).toEqual(["Мои успехи", "Пропуски и ошибки", "Что исправить на этой неделе", "Разбор месяца", "Разбор всего пути", "Разбор отчёта", "Мотивация"]);
  });

  it("markdown убирается", () => {
    expect(cleanAdvice("## Итог\n**Хорошо:** держите темп\n- пейте воду\n* спите 8 ч\n")).toBe("Итог\nХорошо: держите темп\n• пейте воду\n• спите 8 ч");
  });
});

describe("ответ по частям", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("события делятся по строкам, [DONE] и мусор пропускаются", () => {
    const got: any[] = [];
    let rest = feedSse('data: {"a":1}\r\n\r\ndata: [DONE]\n: ping\ndata: {"b":', (o) => got.push(o));
    expect(got).toEqual([{ a: 1 }]);
    rest = feedSse(rest + '2}\n', (o) => got.push(o));
    expect(got).toEqual([{ a: 1 }, { b: 2 }]);
    expect(rest).toBe("");
  });

  const sse = (events: object[], split = 7) => {
    const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
    const bytes = new TextEncoder().encode(text);
    return new Response(new ReadableStream({
      start(c) { for (let i = 0; i < bytes.length; i += split) c.enqueue(bytes.slice(i, i + split)); c.close(); },
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
  };

  it("DeepSeek: текст растёт, итог очищен от markdown", async () => {
    await setKey("DEEPSEEK", "sk-test-0000000000000000");
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "deepseek-pro" }, { id: "deepseek-flash" }] }));
      bodies.push(JSON.parse(String(init?.body)));
      return sse([
        { choices: [{ delta: { content: "**Успехи:** " } }] },
        { choices: [{ delta: { content: "вы 8 раз " } }] },
        { choices: [{ delta: { content: "потренировались." }, finish_reason: "stop" }] },
      ]);
    }));
    const parts: string[] = [];
    const text = await advisorAnswer({ provider: "DEEPSEEK", prefs: {} }, "данные", [], "Мои успехи", (t) => parts.push(t));
    expect(text).toBe("Успехи: вы 8 раз потренировались.");
    expect(parts.length).toBe(3);
    expect(parts[parts.length - 1]).toBe(text);
    expect(bodies[0].stream).toBe(true);
    expect(bodies[0].model).toBe("deepseek-pro");
  });

  it("Gemini: части без «мыслей», ошибка сервера понятна", async () => {
    await setKey("GEMINI", "AIza-test-000000000000000000000");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).includes("/models?")) return new Response(JSON.stringify({ models: [{ name: "models/gemini-3.5-flash-lite" }] }));
      expect(String(url)).toContain(":streamGenerateContent?alt=sse");
      return sse([
        { candidates: [{ content: { parts: [{ text: "думаю…", thought: true }] } }] },
        { candidates: [{ content: { parts: [{ text: "Пейте " }] } }] },
        { candidates: [{ content: { parts: [{ text: "больше воды." }] }, finishReason: "STOP" }] },
      ], 5);
    }));
    const parts: string[] = [];
    expect(await advisorAnswer({ provider: "GEMINI", prefs: {} }, "д", [], "в", (t) => parts.push(t))).toBe("Пейте больше воды.");
    expect(parts).toEqual(["Пейте", "Пейте больше воды."]);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "quota per day" } }), { status: 429 })));
    await expect(advisorAnswer({ provider: "GEMINI", prefs: { gmodel_ADVICE: "gemini-3.5-flash-lite" } }, "д", [], "в", () => {})).rejects.toThrow(/Дневной лимит/);
  });

  it("ChatGPT: обрыв по длине — понятная ошибка", async () => {
    await setKey("OPENAI", "sk-test-1111111111111111");
    vi.stubGlobal("fetch", vi.fn(async () => sse([{ choices: [{ delta: { content: "Начало" } }] }, { choices: [{ delta: {}, finish_reason: "length" }] }])));
    await expect(advisorAnswer({ provider: "OPENAI", prefs: { cmodel_OPENAI_ADVICE: "gpt-6.2-sol" } }, "д", [], "в", () => {})).rejects.toThrow(/оборвался/);
  });
});

describe("избранное", () => {
  it("сохраняется и удаляется", async () => {
    const id = await addAdvisorFavorite("Мои успехи", "Вы молодец.");
    expect(getState().data.advisorFavorites.find((f) => f.id === id)).toMatchObject({ question: "Мои успехи", text: "Вы молодец.", quoteIds: "" });
    await deleteAdvisorFavorite(id);
    expect(getState().data.advisorFavorites.find((f) => f.id === id)).toBeUndefined();
  });
});
