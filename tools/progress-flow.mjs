// Walks «Прогресс», the steps windows and the «Новое достижение!» window on the dev build (npx vite --port 5181)
// with made-up data and takes screenshots.
// Usage: node tools/progress-flow.mjs <out-dir> [width] [height] [dark]
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? ".";
const w = +(process.argv[3] ?? 390), h = +(process.argv[4] ?? 844);
const dark = process.argv[5] === "dark";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://localhost:5181/";

const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--hide-scrollbars"] });
const ctx = await browser.createBrowserContext();
await ctx.overridePermissions(base, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
page.on("response", (r) => r.status() >= 400 && errors.push(`http ${r.status()}: ${r.url()}`));
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitText = (t, timeout = 15000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t);
let n = 0;
const shot = async (name, full = false) => {
  await sleep(700);
  await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: full });
  console.log("shot", name);
};
const click = async (t, { exact = false } = {}) => {
  const ok = await page.evaluate((t, exact) => {
    const els = [...document.querySelectorAll("button")].reverse(); // topmost window first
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
const scrollTo = (text) => page.evaluate((t) => {
  const el = [...document.querySelectorAll("h2")].find((x) => x.innerText.startsWith(t));
  el?.scrollIntoView({ block: "start" });
  window.scrollBy(0, -12);
}, text);

// ---- the «Новое достижение!» window on start
await page.goto(base + `?demo&achv${dark ? "&dark" : ""}#progress`, { waitUntil: "networkidle0" });
await waitText("Новые достижения");
await page.evaluate(() => document.fonts.ready);
await shot("achievements-new");
await click("Отлично!");
await sleep(400);
check(!(await body()).includes("Новые достижения"), "окно достижений закрылось");

// ---- the tab
await page.goto(base + `?demo${dark ? "&dark" : ""}#progress`, { waitUntil: "networkidle0" });
await waitText("Последние 30 дней");
await page.evaluate(() => document.fonts.ready);
await sleep(900);
await shot("top");
await shot("full", true);
const t = await body();
check(t.includes("Выполнено") && t.includes("запланированных"), "тренировки по плану");
check(t.includes("Личные рекорды"), "личные рекорды");
check(t.includes("Ср. дефицит в день"), "неделя калорий");
check(t.includes("Достижения ·"), "достижения");
check(!t.includes("Сон"), "сна нет без данных браслета");

await scrollTo("Тренировки");
await shot("workouts");
await scrollTo("Упражнения");
await shot("exercises");
await scrollTo("По группам мышц");
await shot("muscles");
await click("Показать паутинкой");
await waitText("Баланс мышц");
await shot("radar");
await page.keyboard.press("Escape");
await scrollTo("Питание");
await shot("nutrition");
await page.evaluate(() => document.querySelector(".wb-section svg")?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 60, clientY: 0 })));
await scrollTo("Шаги");
await shot("steps-chart");
await scrollTo("Достижения");
await shot("achievements");
await page.evaluate(() => document.querySelector(".ach-tile.got")?.click());
await waitText("Получено");
await shot("achievement");
await page.keyboard.press("Escape");
await page.evaluate(() => document.querySelector(".fact-card")?.click());
await waitText("Почему жёсткие диеты");
await shot("fact");
await page.keyboard.press("Escape");

for (const [label, name] of [["Неделя", "week"], ["Год", "year"], ["Всё время", "all"]]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await click(label, { exact: true });
  await shot("period-" + name);
}

// ---- steps: paste from the shortcut, then by hand
await page.evaluate(() => navigator.clipboard.writeText("2026-12-10 7400\n11 дек. 2026 г. 12 050\nне строка"));
await click("Главная");
await waitText("Шаги сегодня");
await shot("home", true);
await click("Записать шаги");
await waitText("Вставить из «Команды»");
await shot("steps");
await click("Вставить из «Команды»");
await waitText("Шаги из «Команды»");
await shot("steps-paste");
const pasted = await body();
check(pasted.includes("Нашлось 2 дня"), "из буфера нашлось 2 дня");
await click("Сохранить", { exact: true });
await sleep(400);
await click("Как настроить «Команду»");
await waitText("Найти образцы здоровья");
await shot("steps-help");
await click("Понятно", { exact: true });
await page.evaluate(() => window.scrollTo(0, 0));
await page.evaluate(() => { const i = document.querySelector('input[aria-label="Шагов за день"]'); i.value = ""; });
await page.type('input[aria-label="Шагов за день"]', "9500");
await click("Сохранить", { exact: true });
await sleep(500);
check((await body()).includes("9 500") || (await body()).includes("9\u202F500"), "шаги за сегодня записаны");
await click("Закрыть", { exact: true });
await sleep(400);
await shot("home-after");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
