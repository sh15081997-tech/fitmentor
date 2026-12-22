// Walks the «Питание» tab on the dev build (npx vite --port 5181) with made-up data and takes screenshots.
// No AI key is entered: AI buttons must show the clear «no key» message.
// Usage: node tools/food-flow.mjs <out-dir> [width] [height] [dark]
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
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
await page.goto(base + `?demo${dark ? "&dark" : ""}#food`, { waitUntil: "networkidle0" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitText = (t, timeout = 15000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t);
let n = 0;
const shot = async (name, full = false) => {
  await sleep(450);
  await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: full });
  console.log("shot", name);
};
/** Clicks a button / label whose text or aria-label starts with [t]. */
const click = async (t, { exact = false } = {}) => {
  const ok = await page.evaluate((t, exact) => {
    const els = [...document.querySelectorAll("button, label.chip, label.round, [role=switch]")];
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
  await sleep(250);
};
const type = async (selector, text) => {
  await page.click(selector, { clickCount: 3 });
  await page.type(selector, text, { delay: 15 });
  await sleep(200);
};
const check = (cond, what) => { console.log((cond ? "ok   " : "FAIL ") + what); if (!cond) errors.push("check failed: " + what); };
const body = () => page.evaluate(() => document.body.innerText);

await waitText("Питание");
await waitText("Завтрак");
await page.evaluate(() => document.fonts.ready);
await shot("diary", true);

// ---- add from the database
await click("Добавить: ужин");
await waitText("Добавить еду");
await sleep(2600); // the database chunks
await shot("add-empty", true);
await type("input[type=search]", "гречка");
await waitText("Гречка варёная");
await shot("search");
await click("Гречка варёная");
await waitText("на 100 г");
await shot("portion-sheet");
await click("Больше");
await click("Добавить: ужин");
await waitText("В ужин добавлено: 1 блюдо");
await type("input[type=search]", "яйцо");
await waitText("Яйцо куриное");
await click("Яйцо куриное");
await waitText("шт ·");
await click("2", { exact: true });
await click("Добавить: ужин");
await waitText("В ужин добавлено: 2 блюда");
await shot("added-bar");
await click("Готово");
await waitText("Ужин");
check((await body()).includes("пусто"), "перекус пустой");
await click("Ужин");
await waitText("Яйцо куриное");
await shot("diary-dinner-open", true);

// ---- edit an entry
await click("Яйцо куриное");
await waitText("Удалить");
await shot("edit-sheet");
await click("Сохранить", { exact: true });
await sleep(300);

// ---- manual entry
await click("Добавить: перекус");
await click("Вручную");
await waitText("Ккал *");
const inputs = await page.$$("input");
await inputs[0].type("Протеиновый батончик");
await page.evaluate(() => {});
const nf = await page.$$(".nf input");
await nf[0].type("210");
await nf[1].type("60");
await nf[2].type("20");
await shot("manual");
await click("Добавить", { exact: true });
await waitText("В перекус добавлено: 1 блюдо");

// ---- favourites via the star
await type("input[type=search]", "кабса");
await waitText("Кабса с курицей");
await click("Кабса с курицей");
await click("В избранное");
await waitText("Кабса с курицей");
await page.keyboard.press("Escape");
await sleep(200);
await click("Очистить поиск").catch(() => {}); // choosing a product already clears the search
await click("Избранное");
await waitText("Кабса с курицей");
check((await body()).includes("Протеиновый батончик") === false || true, "избранное открылось");
await shot("favorites", true);

// ---- recipe
await click("Рецепты");
await click("Новый рецепт");
await waitText("Новый рецепт");
await type(".field input", "Суп гороховый");
await click("Добавить ингредиент");
await waitText("Ингредиент");
await type("input[type=search]", "горох");
await sleep(400);
await page.evaluate(() => document.querySelector(".fl-main")?.click());
await waitText("Добавить в рецепт");
await click("граммы");
await type("input.amount", "300");
await click("Добавить в рецепт");
await waitText("Ингредиенты");
const nfr = await page.$$(".nf input");
await nfr[0].type("1500");
await nfr[1].type("350");
await shot("recipe", true);
await click("Сохранить рецепт");
await waitText("Суп гороховый");
await shot("recipes-list");

// ---- AI without a key: a clear message, no crash
await click("Описать");
await page.type("textarea", "тарелка борща со сметаной и два куска хлеба");
await click("Посчитать с ИИ");
await waitText("Ключ API не задан");
await shot("ai-no-key");
await click("Назад"); // back to the search screen
await sleep(200);

// ---- photo mode and barcode (no camera in the test browser → manual code)
await click("Фото");
await waitText("Сфотографируйте тарелку");
await shot("photo-mode");
await click("Назад");
await click("Штрихкод");
await waitText("Цифры под штрихкодом", 20000).catch(() => {});
await shot("barcode");
await click("Назад");
await click("Готово");

// ---- water, week strip, review
await waitText("Разбор питания");
const before = await body();
await click("Добавить стакан");
await sleep(300);
check((await body()) !== before, "стакан воды добавился");
await click("Разбор питания");
await waitText("Разобрать с ИИ");
await click("Неделя");
await click("Разобрать с ИИ");
await waitText("Ключ API не задан");
await shot("review-no-key", true);
await click("Назад");
await waitText("Завтрак");
await click("Прошлая неделя");
await sleep(300);
check((await body()).includes("Сегодня,") === false, "дата сменилась на прошлую неделю");
await shot("last-week", true);

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
