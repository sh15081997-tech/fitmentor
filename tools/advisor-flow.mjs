// Walks «Разбор с ИИ» on the dev build (npx vite --port 5181) with made-up data and a pretend AI: a fake key and a
// stand-in for the DeepSeek server that types a ready answer piece by piece. No real AI is called.
// Usage: node tools/advisor-flow.mjs <out-dir> [width] [height] [dark]
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? ".";
const w = +(process.argv[3] ?? 390), h = +(process.argv[4] ?? 844);
const dark = process.argv[5] === "dark";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://localhost:5181/";

const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--hide-scrollbars"] });
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && !m.text().includes("401") && errors.push("console: " + m.text()));
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitText = (t, timeout = 15000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t);
let n = 0;
const shot = async (name, full = false) => {
  await sleep(500);
  await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: full });
  console.log("shot", name);
};
const click = async (t, { exact = false } = {}) => {
  const ok = await page.evaluate((t, exact) => {
    const els = [...document.querySelectorAll("button")].reverse();
    const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim();
    const el = els.find((e) => {
      const a = norm(e.getAttribute("aria-label")), x = norm(e.innerText);
      return exact ? a === t || x === t : a.startsWith(t) || x.startsWith(t);
    });
    if (!el || el.disabled) return false;
    el.click();
    return true;
  }, t, exact);
  if (!ok) throw new Error("no button: " + t);
  await sleep(300);
};
const check = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) errors.push("check failed: " + what); };
const body = () => page.evaluate(() => document.body.innerText);

const ANSWERS = [
  "**Ваши успехи за месяц:**\n- Тренировки: 8 из 10 запланированных, две недели подряд без пропусков.\n- Вес: с 86,4 до 84,3 кг — минус 2,1 кг, в среднем 0,6 кг в неделю. Это здоровый темп.\n- Рабочие веса растут: приседания с гантелями — с 14 до 16 кг.\n- Шаги: в среднем почти 9 000 в день.\n\nЧто держится: вы записываете еду 8 дней подряд. Продолжайте — именно эта привычка даёт точный дефицит.",
  "Да, можно. Белка вам нужно около 151 г в день, а в последние дни выходит 80–110 г.\n\n• На завтрак добавьте 150 г творога или 2 яйца — это +20–25 г.\n• В перекус — греческий йогурт вместо печенья.\n• На ужин — порция рыбы или курицы 150 г.\n\nТак вы доберёте белок, не выходя за 2140 ккал.",
];

// Pretend AI: a fake DeepSeek key, and the server's streamed answer typed piece by piece.
async function connectPretendAi(mode = "ok") {
  await page.evaluate(async (answers, mode) => {
    const { setKey } = await import("/src/ai/keys.ts");
    // The same copy of the store the app uses (the dev server may add «?t=…» to its address).
    const storeUrl = performance.getEntriesByType("resource").map((e) => e.name).find((u) => /\/src\/store\.ts\?t=/.test(u)) ?? "/src/store.ts";
    const { setPref } = await import(storeUrl);
    await setKey("DEEPSEEK", "sk-test-0000000000000000");
    await setPref("ai_provider", "DEEPSEEK");
    await setPref("cmodel_DEEPSEEK_ADVICE", "deepseek-pro");
    let i = 0;
    const real = window.__realFetch ?? window.fetch;
    window.__realFetch = real;
    window.fetch = async (url, init) => {
      if (!String(url).startsWith("https://api.deepseek.com")) return real(url, init);
      if (mode === "error") return new Response(JSON.stringify({ error: { message: "Authentication Fails", code: "invalid_api_key" } }), { status: 401 });
      const text = answers[Math.min(i++, answers.length - 1)];
      const enc = new TextEncoder();
      const pieces = text.match(/[\s\S]{1,14}/g);
      return new Response(new ReadableStream({
        async start(c) {
          for (const p of pieces) {
            c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`));
            await new Promise((r) => setTimeout(r, 90));
          }
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`));
          c.close();
        },
      }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
    };
  }, ANSWERS, mode);
}

await page.goto(base + `?demo${dark ? "&dark" : ""}#progress`, { waitUntil: "networkidle0" });
await waitText("Последние 30 дней");
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => localStorage.removeItem("advisorExpanded"));
await connectPretendAi();
await sleep(600);
await shot("card-folded");
check((await body()).includes("успехи, пропуски и что исправить"), "карточка свёрнута");

await click("Разбор с ИИ");
await waitText("Мои успехи");
await shot("card-open");
check((await body()).includes("DeepSeek смотрит все ваши данные"), "имя ИИ на карточке");

await click("Мои успехи", { exact: true });
await waitText("Ваши успехи");
check(await page.evaluate(() => !!document.querySelector(".adv-ai.writing")), "ответ печатается по ходу");
await sleep(400);
await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-writing.png` });
check(await page.evaluate(() => getComputedStyle(document.querySelector(".tabbar")).display === "none"), "меню вкладок скрыто");
await waitText("В избранное");
await shot("answer");
const t1 = await body();
check(!t1.includes("**") && t1.includes("• Тренировки"), "markdown убран, списки через •");

await click("В избранное");
await waitText("В избранном");
await page.type('textarea[aria-label="Ваш вопрос"]', "Можно больше белка без лишних калорий?");
await shot("typing");
await click("Отправить");
await waitText("Так вы доберёте белок");
await sleep(400);
await shot("second-answer", true);

await click("Избранное", { exact: true });
await waitText("Избранное");
await shot("favorites");
check((await body()).includes("Мои успехи"), "ответ в избранном");
await click("Назад");
await waitText("Так вы доберёте белок");
check(true, "из избранного — обратно в разговор");
await click("Назад");
await waitText("Последние 30 дней");
check((await body()).includes("Избранное · 1"), "на карточке Избранное · 1");

await click("Свой вопрос");
await page.waitForSelector('textarea[aria-label="Ваш вопрос"]');
check(!(await body()).includes("Так вы доберёте белок"), "разговор стёрся после выхода");
await connectPretendAi("error");
await click("Пропуски и ошибки", { exact: true });
await waitText("Повторить");
await shot("error");
check((await body()).includes("неверный или отозван"), "понятная ошибка ключа");
await connectPretendAi();
await click("Повторить");
await waitText("В избранное");
check(true, "повтор после ошибки сработал");
await click("Назад");

// ready questions on other screens
await click("Питание", { exact: true });
await waitText("Хватает ли мне белка?");
await page.evaluate(() => [...document.querySelectorAll(".adv-quick")].at(-1)?.scrollIntoView({ block: "center" }));
await shot("food-chips");
await click("Хватает ли мне белка?");
await waitText("В избранное");
await shot("food-answer");
await click("Назад");
await click("Тренировки", { exact: true });
await waitText("Почему нет прогресса в весах?");
await page.evaluate(() => [...document.querySelectorAll(".adv-quick")].at(-1)?.scrollIntoView({ block: "center" }));
await shot("workouts-chips");
await click("Главная", { exact: true });
await waitText("Вес");
await page.evaluate(() => [...document.querySelectorAll(".card.tappable")].find((c) => c.innerText.includes("Вес"))?.click());
await waitText("Почему вес скачет?");
await page.evaluate(() => [...document.querySelectorAll(".adv-quick")].at(-1)?.scrollIntoView({ block: "center" }));
await shot("weight-chips");
await click("Почему вес скачет?");
await waitText("В избранное");
check(!(await body()).includes("Взвешивания"), "окно веса закрылось, открыт разговор");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
