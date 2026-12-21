// Walks «Итоги недели» on the dev build (npx vite --port 5181) with made-up data and a pretend AI: a fake key and a
// stand-in for the DeepSeek server that types a ready correction piece by piece. No real AI is called.
// Usage: node tools/weekly-flow.mjs <out-dir> [width] [height] [dark]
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitText = (t, timeout = 20000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t);
let n = 0;
const shot = async (name, full = false) => {
  await sleep(500);
  await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: full });
  console.log("shot", name);
};
const click = async (t, { exact = false } = {}) => {
  const ok = await page.evaluate((t, exact) => {
    const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim();
    const el = [...document.querySelectorAll("button")].reverse().find((e) => {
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
const mod = (name) => page.evaluate((name) =>
  performance.getEntriesByType("resource").map((e) => e.name).find((u) => u.includes(`/src/${name}?t=`)) ?? `/src/${name}`, name);

async function connectPretendAi() {
  const storeUrl = await mod("store.ts");
  const corrUrl = await mod("ai/correction.ts");
  await page.evaluate(async (storeUrl, corrUrl) => {
    const { setKey } = await import("/src/ai/keys.ts");
    const st = await import(storeUrl);
    const { correctionTarget } = await import(corrUrl);
    await setKey("DEEPSEEK", "sk-test-0000000000000000");
    await st.setPref("ai_provider", "DEEPSEEK");
    await st.setPref("cmodel_DEEPSEEK_CORRECTION", "deepseek-pro");
    const plan = st.planOf(st.getState());
    const today = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
    const { targetIndex } = correctionTarget(plan, today);
    const ph = plan.phases[targetIndex];
    const phase = {
      ...ph,
      progression: "Каждую неделю +1 повтор; когда делаете верх диапазона во всех подходах — +2,5 кг.",
      workouts: ph.workouts.map((wk) => ({
        ...wk,
        exercises: wk.exercises.map((e, i) => (i === 0 ? { ...e, weightKg: e.weightKg ? e.weightKg + 2 : e.weightKg, reps: e.weightKg ? e.reps : "12–15" } : e)),
      })),
    };
    if (phase.workouts[1]) phase.workouts[1].exercises = [...phase.workouts[1].exercises.slice(0, -1), { name: "Ягодичный мостик на одной ноге", sets: 3, reps: "15", weightKg: 0, restSec: 60, kcal: 20, technique: "Поднимайте таз за счёт ягодиц, не прогибайте поясницу.", notes: "Замена жима ногами: щадит колено.", catalogId: 0, muscle: "LEGS" }];
    const answer = JSON.stringify({
      summary: "Хорошая неделя: вы выполнили почти все тренировки и записывали еду каждый день. Вес снизился на 0,3 кг — это немного медленнее плана, но в пределах нормы. Белка в среднем 95 г при норме 151 г, а воды — около 2,4 л.",
      achievements: ["Две недели подряд без пропусков тренировок", "Приседания с гантелями: все подходы на верхней границе повторов", "Еда записана 7 дней из 7"],
      changes: ["Приседания с гантелями: 14 → 16 кг", "Жим ногами заменён на ягодичный мостик на одной ноге — щадит колено", "Калории: 2140 → 2080 ккал, чтобы держать темп −0,6 кг в неделю"],
      nutritionAdvice: "Добавьте белок в завтрак — творог или яйца. Воды старайтесь пить 3 л: бутылка на столе помогает.",
      dailyCalories: 2080, proteinG: 151, fatG: 65, carbsG: 222, phase,
    });
    const real = window.__realFetch ?? window.fetch;
    window.__realFetch = real;
    window.fetch = async (url, init) => {
      if (!String(url).startsWith("https://api.deepseek.com")) return real(url, init);
      const enc = new TextEncoder();
      const pieces = answer.match(/[\s\S]{1,60}/g);
      return new Response(new ReadableStream({
        async start(c) {
          for (const p of pieces) {
            c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`));
            await new Promise((r) => setTimeout(r, 40));
          }
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`));
          c.close();
        },
      }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
    };
  }, storeUrl, corrUrl);
}

await page.goto(base + `?demo${dark ? "&dark" : ""}#home`, { waitUntil: "networkidle0" });
await page.evaluate(() => { localStorage.removeItem("weeklyNudgeHiddenUntil"); return document.fonts.ready; });
await page.reload({ waitUntil: "networkidle0" });
await waitText("Пора подвести итоги недели");
await page.evaluate(() => [...document.querySelectorAll("h2")].find((e) => e.innerText.includes("Пора подвести"))?.scrollIntoView({ block: "center" }));
await shot("home-nudge");
check(true, "плашка на «Главной»");

await click("Подвести итоги");
await waitText("ИИ учтёт за последние 7 дней");
check((await body()).includes("Скорректировать план"),"открыт экран «Итоги недели»");
await shot("form");
await connectPretendAi();
await page.type("textarea", "Немного болело колено после выпадов");
await click("Скорректировать план");
await waitText("Пишет корректировку");
await shot("running");
await waitText("Как прошла неделя", 30000);
await shot("review", true);
const t = await body();
check(t.includes("2140 → 2080 ккал"), "нормы: было → стало");
check(t.includes("· изменено") && t.includes("· новое"), "отмечены изменённые и новые упражнения");

await click("Применить");
await waitText("Последняя корректировка");
check(true, "после «Применить» — карточка «Последняя корректировка»");
await page.evaluate(() => [...document.querySelectorAll(".row-card")].find((e) => e.innerText.includes("Итоги недели"))?.scrollIntoView({ block: "center" }));
await shot("overview-card");
const applied = await page.evaluate(async () => {
  const st = await import(performance.getEntriesByType("resource").map((e) => e.name).find((u) => u.includes("/src/store.ts?t=")) ?? "/src/store.ts");
  const s = st.getState();
  return { kcal: st.analysisOf(s).dailyCalories, reviews: s.data.reviews.length };
});
check(applied.kcal === 2080 && applied.reviews === 1, "план и нормы применены, итог записан");

await click("Итоги недели");
await waitText("Прошлые корректировки");
await page.evaluate(() => [...document.querySelectorAll("h2")].find((e) => e.innerText.includes("Прошлые"))?.scrollIntoView({ block: "center" }));
await shot("history");
check((await body()).includes("· применено"), "в истории — «применено»");
await click("Назад");
await click("Главная", { exact: true });
await sleep(500);
check(!(await body()).includes("Пора подвести итоги недели"), "плашка исчезла после итогов");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
