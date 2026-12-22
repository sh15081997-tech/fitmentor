// Screens of the woman's version (dev server on 5181, made-up data): node tools/women-shots.mjs <out-dir>
import puppeteer from "puppeteer-core";
const out = process.argv[2] ?? ".";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true, args: ["--hide-scrollbars"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = [
  ["home-preg", "woman=pregnant#home"], ["home-none", "woman=none#home"], ["home-none-dark", "woman=none&dark#home"], ["home-feed", "woman=feeding#home"],
  ["profile", "woman=none#profile"], ["norms", "woman=pregnant#profile", ["Мои нормы"]], ["womanform", "woman=pregnant#profile", ["Беременность и кормление"]],
  ["cycle", "woman=none#profile", ["Календарь цикла"]], ["look", "woman=none#profile", ["Оформление"]],
  ["work", "woman=none#workouts"], ["work-dark", "woman=none&dark#workouts"], ["unsafe", "woman=pregnant&oldplan#workouts"], ["setup", "woman=pregnant#workouts", ["Новый план", "Да, разрешил"]],
  ["library", "woman=none#workouts", ["Упражнения"]], ["library-preg-waist", "woman=pregnant#workouts", ["Упражнения", "Талия и живот"]], ["detail", "woman=none#workouts", ["Посмотреть|Начать"]],
  ["viewer", "woman=none#workouts", ["Упражнения", "Ягодичный мостик"]], ["session", "woman=none#workouts", ["Начать", "Начать тренировку", "Дальше|Пропустить|Начать упражнения"]],
  ["rec-home", "woman=feeding&gap#home"], ["rec", "woman=feeding&gap#profile", ["Восстановление после родов"], 390, 2900], ["rec-new", "woman=feeding#profile", ["Восстановление после родов"], 390, 2600],
  ["rec-run", "woman=feeding&gap#profile", ["Восстановление после родов", "Начать занятие"]], ["rec-gap", "woman=feeding&gap#profile", ["Восстановление после родов", "Измерить снова"], 390, 1250],
  ["rec-ask", "woman=feeding&gap#profile", ["Восстановление после родов", "Перейти дальше", "Подтекает"]], ["rec-form", "woman=feeding&gap#profile", ["Беременность и кормление"], 390, 1500],
  ["rec-warm", "woman=feeding&gap#workouts", ["Начать"]], ["rec-lib", "woman=none#workouts", ["Упражнения"]], ["rec-dark", "woman=feeding&gap&dark#profile", ["Восстановление после родов"]], ["rec-ipad", "woman=feeding&gap#profile", ["Восстановление после родов"], 820, 1180],
  ["man-work", "#workouts"], ["man-detail", "#workouts", ["Посмотреть|Начать"]], ["man-viewer", "#workouts", ["Посмотреть|Начать", "Жим гантелей"]],
  ["ipad-library", "woman=none#workouts", ["Упражнения"], 820, 1180], ["ipad-home", "woman=none#home", [], 1180, 820],
];
const only = process.argv[3]?.split(",");
await Promise.all([0, 1, 2, 3].map(async (k) => {
  for (const [name, q, clicks = [], w = 390, h = 844] of J.filter((j) => !only || only.includes(j[0])).filter((_, i) => i % 4 === k)) {
    const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 1.5, hasTouch: true });
    await p.goto(`http://localhost:5181/?demo&${q}`, { waitUntil: "networkidle0" });
    await sleep(700);
    for (const c of clicks) {
      const ok = await p.evaluate((c) => { const l = [...document.querySelectorAll("button")]; const names = c.split("|"); const el = names.map((n) => l.filter((x) => x.innerText.replace(/^[^\p{L}«]+/u, "").startsWith(n) && !x.disabled).pop()).find(Boolean); el?.click(); return !!el; }, c);
      if (!ok) errs.push("no button " + c);
      await sleep(450);
    }
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: !clicks.length || !(/^rec-?/.test(name) || ["viewer", "man-viewer", "session"].includes(name)) });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(name, wide ? "WIDER THAN SCREEN" : "ok", errs.join(" | "));
    await ctx.close();
  }
}));
await b.close();
