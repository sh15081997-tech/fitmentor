// Opens the published site in Edge at iPhone size, waits for the offline cache,
// then reloads without the internet and reports what is on screen.
import puppeteer from "puppeteer-core";

const url = process.argv[2] ?? "https://sh15081997-tech.github.io/fitmentor/";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: edge, headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url, { waitUntil: "networkidle0" });
  const sw = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15000))]);
    return reg ? reg.scope : "no service worker";
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => /Сегодня|Привет! Я ФитМентор/.test(document.body.innerText), { timeout: 10000 });
  const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 160);
  console.log(JSON.stringify({ sw, offline: text, errors }, null, 1));
} finally {
  await browser.close();
}
