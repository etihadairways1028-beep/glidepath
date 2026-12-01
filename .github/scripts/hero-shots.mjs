import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs"; mkdirSync("shots", { recursive: true });
import fs from "node:fs";
const b = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const out = {};
for (const [dev, w, h, dpr, routes] of [["ipad", 1180, 820, 1.5, ["home", "map", "flight", "remote", "charts", "copilot", "more"]], ["phone", 390, 844, 2, ["home", "map", "flight", "remote", "copilot", "more"]]]) {
  const pg = await b.newPage(); await pg.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: dev === "phone", hasTouch: dev === "phone" });
  await pg.evaluateOnNewDocument(() => { try { Object.defineProperty(window, "liquidGlass", { value: { attach() {}, watch() {} }, writable: false }); } catch {} window.GP_AIRSHOW_FIRST = 9e9; localStorage.setItem("glidepath.welcomed", "1"); const k = "glidepath.settings"; let s = {}; try { s = JSON.parse(localStorage.getItem(k) || "{}"); } catch {} s.theme = "dark"; localStorage.setItem(k, JSON.stringify(s)); });
  await pg.goto("https://glidepath-ad9.pages.dev/app/?demo=1#/home", { waitUntil: "domcontentloaded", timeout: 60000 }); await sleep(15000);
  await pg.addStyleTag({ content: ".gs-msg, .toast, .fo-btn, .fo-mic, .install-card, .wn-sheet, [class*=toast]{display:none!important}" });
  out[dev] = { tabs: await pg.evaluate(() => [...document.querySelectorAll(".tabbar a, .tabbar button")].map((e) => { const r = e.getBoundingClientRect(); return { label: e.textContent.trim(), href: e.getAttribute("href"), x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight }; })) };
  for (const r of routes) {
    if (r === "more") { await pg.evaluate(() => { location.hash = "#/home"; }); await sleep(1500); await pg.evaluate(() => { const m = [...document.querySelectorAll(".tabbar a, .tabbar button")].find((e) => /More/.test(e.textContent)); m?.click(); }); await sleep(1500); }
    else { await pg.evaluate((x) => { location.hash = "#/" + x; }, r); await sleep(5000); }
    await pg.screenshot({ path: `shots/${dev}-${r}.png` });
    if (r === "more") { await pg.keyboard.press("Escape"); await sleep(500); }
  }
  await pg.close();
}
fs.writeFileSync("shots/tabs.json", JSON.stringify(out, null, 1));
await b.close();
