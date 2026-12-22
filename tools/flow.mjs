// Walks the whole questionnaire in a fresh browser (no AI key: «Пока без ИИ»), screenshots every screen.
// Usage: node tools/flow.mjs <out-dir> [width] [height] [dark]
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? ".";
const w = Number(process.argv[3] ?? 390), h = Number(process.argv[4] ?? 844);
const dark = process.argv[5] === "dark";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const tag = `${w}x${h}${dark ? "-dark" : ""}`;

const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--hide-scrollbars"] });
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
if (dark) await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
await page.goto("http://localhost:5181/", { waitUntil: "networkidle0" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const title = () => page.$eval(".wiz h1", (e) => e.textContent);
const waitTitle = async (t) => page.waitForFunction((t) => document.querySelector(".wiz h1")?.textContent === t, { timeout: 20000 }, t);
let n = 0;
const shot = async () => {
  await page.evaluate(() => document.fonts.ready);
  await sleep(350);
  const t = await title();
  n++;
  await page.screenshot({ path: `${out}/${tag}-${String(n).padStart(2, "0")}.png`, fullPage: true });
  console.log(n, t);
};
const click = async (text, sel = "button") => {
  const ok = await page.evaluate((text, sel) => {
    const el = [...document.querySelectorAll(sel)].find((b) => b.textContent.replace(/^[^\p{L}]+/u, "").startsWith(text) && !b.disabled);
    if (!el) return false;
    el.click();
    return true;
  }, text, sel);
  if (!ok) throw new Error(`no button «${text}» on «${await title()}»`);
};
const nextBtn = () => click("", ".wiz-bar .btn.wide:last-child");

await waitTitle("Привет! Я ФитМентор"); await shot();
await click("Начать");
await waitTitle("Выберите ИИ"); await shot();
await click("Gemini"); await sleep(200); await shot();
await click("Пока без ИИ");
await waitTitle("Ваш пол"); await shot();
// woman=pregnant | feeding | none: her questions; without it — a man.
const woman = process.argv.find((a) => a.startsWith("woman="))?.slice(6);
await click(woman ? "Женский" : "Мужской");
if (woman) {
  await waitTitle("Беременность и кормление"); await shot();
  await click({ pregnant: "Я беременна", feeding: "Кормлю грудью", none: "Ничего из этого" }[woman]);
  if (woman === "feeding") await page.evaluate(() => {
    const i = document.querySelector('input[type="date"]'), d = new Date(Date.now() - 100 * 86400000);
    i.value = d.toISOString().slice(0, 10); i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await sleep(200); await shot(); await nextBtn();
}
await waitTitle("Какая у вас главная цель?"); await shot();
await click(woman === "pregnant" ? "Здоров" : "Похудеть");
await waitTitle("Давайте знакомиться");
await nextBtn(); await sleep(200); await shot(); // errors shown: no name
await page.type("#name", "Тест");
await nextBtn();
await waitTitle("Рост и вес"); await shot();
await nextBtn();
if (woman !== "pregnant") await waitTitle("Какой вес — ваша цель?"); await sleep(400); await shot();
for (;;) {
  const t = await title();
  if (t === "Питание") break;
  await nextBtn();
  await page.waitForFunction((t) => document.querySelector(".wiz h1")?.textContent !== t, { timeout: 5000 }, t);
  const nt = await title();
  if (nt === "Есть ли ограничения по здоровью?") { await shot(); await click("Всё в порядке"); await page.waitForFunction(() => document.querySelector(".wiz h1")?.textContent !== "Есть ли ограничения по здоровью?"); }
  await shot();
}
await nextBtn();
await waitTitle("Составляю ваш план"); await shot();
await waitTitle(woman === "pregnant" ? "Что вас ждёт" : "Ваш прогноз"); await sleep(300); await shot();
await nextBtn();
await waitTitle("Ваши нормы"); await shot();
await nextBtn();
await page.waitForFunction(() => document.body.innerText.includes("Дефицит") || document.body.innerText.includes("Профицит") || document.body.innerText.includes("Съедено сегодня"), { timeout: 10000 });
await sleep(800);
n++; await page.screenshot({ path: `${out}/${tag}-${String(n).padStart(2, "0")}.png`, fullPage: true }); console.log(n, "home");
await page.goto("http://localhost:5181/#profile", { waitUntil: "networkidle0" });
await sleep(600);
n++; await page.screenshot({ path: `${out}/${tag}-${String(n).padStart(2, "0")}.png`, fullPage: true }); console.log(n, "profile");
const kv = await page.evaluate(() => document.body.innerText.includes("Не подключён"));
console.log("AI row says not connected:", kv);
console.log("errors:", errors.length ? errors : "none");
await browser.close();
