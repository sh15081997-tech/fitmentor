// Recovery after birth by real taps: node tools/recovery-flow.mjs (dev server on 5181)
import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const p = await b.newPage(); const errs = []; let bad = 0;
p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (t) => { const ok = await p.evaluate((t) => { const e = [...document.querySelectorAll("button")].filter((x) => x.innerText.trim().startsWith(t) && !x.disabled).pop(); e?.click(); return !!e; }, t); if (!ok) { bad++; console.log("FAIL no button", t); } await sleep(350); };
const has = (t) => p.evaluate((t) => document.body.innerText.includes(t), t);
const check = (v, t) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", t); };
const open = async (h) => { await p.goto(`http://localhost:5181/?x${Math.random()}#${h}`, { waitUntil: "networkidle0" }); await sleep(600); };
const plan = () => p.evaluate(async () => { const s = await import("/src/store.ts"); return JSON.stringify(s.planOf(s.getState())); });
const has2 = async (re) => re.test(await plan());

// a man's old plan with crunches in a woman's app, the birth long ago
await p.goto("http://localhost:5181/?demo&woman=none#profile", { waitUntil: "networkidle0" }); await sleep(600);
await p.evaluate(async () => { const s = await import("/src/store.ts"); const w = await import("/src/workouts/women.ts"); const t = await import("/src/ui/workouts/toPlan.ts");
  const pl = structuredClone(s.planOf(s.getState())); pl.phases[0].workouts[0].exercises.push(t.toPlan(w.WOMEN.find((x) => x.move === "crunch"))); await s.savePlan(pl); });
check(await has2(/"Скручивания"/), "в плане есть скручивания");
await open("profile"); await click("Восстановление после родов");
check(await has("Ступень 1 из 4"), "раздел открыт");
await click("Проверить себя"); await click("3"); await click("Да"); await click("Сохранить"); await sleep(500);
check(await has("3 пальца"), "измерение сохранено"); check(!(await has2(/"Скручивания"/)), "скручивания убраны из плана");
check(await has("Покажитесь врачу"), "совет показаться врачу");
await click("Начать занятие");
for (let i = 0; i < 20 && !(await has("Закончить занятие")); i++) await click("Дальше");
await click("Закончить занятие"); check(await has("Повторить занятие"), "занятие отмечено");
await click("Да, разрешил"); check(await has("Ещё 5 занятий"), "счёт занятий");
await open("home"); check(await has("Сделано сегодня"), "отметка на главной после перезапуска");
await p.evaluate(async () => { const s = await import("/src/store.ts"); const r = JSON.parse(s.getState().prefs.web_recovery); await s.setPref("web_recovery", JSON.stringify({ ...r, onStep: 6 })); });
await open("profile"); await click("Восстановление после родов"); await click("Перейти дальше"); await click("Тяжесть"); await click("Остаться"); 
check(await has("Остаёмся на ступени 1"), "симптом оставляет на ступени"); await click("Понятно"); check(await has("Ступень 1 из 4"), "ступень прежняя");
await p.evaluate(async () => { const s = await import("/src/store.ts"); const r = JSON.parse(s.getState().prefs.web_recovery); await s.setPref("web_recovery", JSON.stringify({ ...r, onStep: 6 })); });
await click("Перейти дальше"); await click("Нет, всё"); check(await has("Ступень 2 из 4"), "без симптомов — следующая ступень");
await open("workouts"); await click("Начать"); await click("Сначала восстановление"); check(await has("1 из 3"), "короткий блок перед тренировкой"); await click("Дальше"); await click("Дальше"); await click("Готово");
await click("Начать тренировку"); check(await has("Сначала восстановление"), "блок есть и в разминке");
console.log(bad ? `FAILED ${bad}` : "all ok", "| errors:", errs.join(" | ") || "none"); await b.close();
