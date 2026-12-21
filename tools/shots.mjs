// Screenshots of the dev build (npx vite --port 5181) at iPhone and iPad sizes, made-up data only.
// Usage: node tools/shots.mjs <out-dir>
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? ".";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://localhost:5181/";

const shots = [
  { name: "iphone-home", w: 390, h: 844, q: "?demo#home", full: true },
  { name: "iphone-home-dark", w: 390, h: 844, q: "?demo&dark#home", full: true },
  { name: "iphone-backup-reminder", w: 390, h: 844, q: "?demo&nudge#home", full: true, wait: "Сделайте резервную копию" },
  { name: "iphone-profile", w: 390, h: 844, q: "?demo#profile" },
  { name: "ipad-home", w: 820, h: 1180, q: "?demo#home" },
  { name: "ipad-home-dark-landscape", w: 1180, h: 820, q: "?demo&dark#home" },
];

const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--hide-scrollbars"] });
for (const s of shots) {
  const ctx = await browser.createBrowserContext(); // fresh storage for every shot
  const page = await ctx.newPage();
  await page.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 2 });
  await page.goto(base + s.q, { waitUntil: "networkidle0" });
  await page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 15000 }, s.wait ?? (s.q.includes("profile") ? "Открыть копию" : "Дефицит"));
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 900)); // bars and fonts settle
  await page.screenshot({ path: `${out}/${s.name}.png`, fullPage: !!s.full });
  await ctx.close();
  console.log("ok", s.name);
}
await browser.close();
