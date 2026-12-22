// Walks the «Тренировки» tab and the weight windows on the dev build (npx vite --port 5181) with made-up data
// and takes screenshots. No AI key: plan creation must say how to connect the AI.
// Usage: node tools/workouts-flow.mjs <out-dir> [width] [height] [dark]
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? ".";
const w = +(process.argv[3] ?? 390), h = +(process.argv[4] ?? 844);
const dark = process.argv[5] === "dark";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://localhost:5181/";

const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
page.on("response", (r) => r.status() >= 400 && errors.push(`http ${r.status()}: ${r.url()}`));
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
await page.goto(base + `?demo${dark ? "&dark" : ""}#workouts`, { waitUntil: "networkidle0" });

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
    const els = [...document.querySelectorAll("button, [role=menuitem]")].reverse(); // topmost window first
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

await waitText("Эта неделя");
await page.evaluate(() => document.fonts.ready);
await sleep(800);
await shot("overview", true);
check((await body()).includes("Фаза 1 из 3"), "фаза плана видна");

await click("Серия тренировок");
await waitText("подряд без пропусков плана");
await shot("streak");
await page.keyboard.press("Escape");
await sleep(200);

// ---- today's workout
await click("Начать", { exact: true });
await waitText("Начать тренировку");
await sleep(800);
await shot("detail", true);
check(await page.evaluate(() => document.querySelectorAll(".motion-tile svg").length > 0), "рисунки упражнений есть");

await click("Действия: Жим гантелей лёжа");
await shot("menu");
await click("Заменить");
await waitText("Заменить упражнение");
await shot("picker");
await click("Жим ногами");
await waitText("Где изменить?");
await shot("where");
await click("Только в этот день");
await waitText("изменено на этот день");
check((await body()).includes("Жим ногами"), "упражнение заменено");

await page.evaluate(() => document.querySelector(".ex-main")?.click());
await waitText("Понятно");
await sleep(1600);
await shot("viewer");
await click("Понятно");

// ---- session
await click("Начать тренировку");
await waitText("Разминка готова");
await shot("warmup");
await click("Запустить таймер");
await sleep(1500);
await shot("warmup-running");
check((await body()).includes("Пауза"), "таймер разминки идёт");
check(await page.evaluate(() => getComputedStyle(document.querySelector(".tabbar")).display === "none"), "меню вкладок скрыто");
await click("Разминка готова");
await waitText("Подход 1 из");
await shot("exercise");
await click("Больше");
await click("Тяжелее");
await click("Подход сделан");
await waitText("Отдых");
await shot("rest");
await click("Пропустить", { exact: true });
await waitText("Подход 2 из");
await click("Все упражнения");
await waitText("Отменить тренировку без сохранения");
await shot("step-list");
await click("Заминка");
await waitText("Завершить тренировку");
await shot("cooldown");
await click("Завершить тренировку");
await waitText("Насколько тяжело было?");
await click("Тяжело", { exact: true });
await shot("finish");
await click("Сохранить", { exact: true });
await waitText("Готово");
await sleep(600);
await shot("celebrate");
await sleep(2500);
await click("Готово");
await waitText("Эта неделя");
check((await body()).includes("Выполнено сегодня"), "сегодняшняя тренировка отмечена");

// ---- plan, history, new plan
await click("Весь план");
await waitText("О программе");
await shot("full-plan", true);
await click("Назад");
await click("История");
await waitText("Всего:");
await page.evaluate(() => document.querySelector(".hist-head")?.click());
await sleep(300);
await shot("history", true);
await click("Назад");
await click("Новый план");
await waitText("ИИ учтёт");
await shot("setup", true);
check((await body()).includes("подключите его"), "без ключа подсказка про ИИ");
await click("Назад");

// ---- weight on «Главная»
await click("Главная");
await waitText("Вес");
await sleep(500);
await shot("home", true);
await click("Записать вес");
await waitText("Лучше взвешиваться утром");
await shot("record-weight");
await click("Меньше на 0,1 кг");
await click("Сохранить");
await sleep(500);
await page.evaluate(() => document.querySelector(".card.tappable")?.click());
await waitText("Взвешивания");
await shot("weight");
await click("Год", { exact: true });
await shot("weight-year");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
