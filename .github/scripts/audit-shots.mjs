// The live website and app (demo flight) on desktop and phone, with real map tiles: for reviewing the design.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const SITE = process.env.SITE || "https://glidepath-ad9.pages.dev";
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const DEV = { d: { width: 1440, height: 900, deviceScaleFactor: 1 }, p: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const shot = async (pg, name) => { await pg.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 72 }); console.log("shot", name); };
for (const [k, vp] of Object.entries(DEV)) {
  const pg = await b.newPage(); await pg.setViewport(vp);
  if (k === "p") await pg.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1");
  // Website
  for (const [n, path] of [["site-home", "/"], ["site-features", "/features.html"], ["site-support", "/support.html"]]) {
    try { await pg.goto(SITE + path, { waitUntil: "networkidle2", timeout: 60000 }); await sleep(3500); await shot(pg, `${k}-${n}`);
      if (n === "site-home") { for (const f of [0.18, 0.36, 0.55, 0.75, 0.95]) { await pg.evaluate((f) => window.scrollTo(0, document.body.scrollHeight * f), f); await sleep(1600); await shot(pg, `${k}-${n}-${Math.round(f * 100)}`); } }
    } catch (e) { console.log("fail", n, e.message); }
  }
  // App, demo flight
  await pg.goto(SITE + "/app/?demo=1#/home", { waitUntil: "networkidle2", timeout: 60000 }); await sleep(9000);
  for (const r of ["home", "map", "flight", "remote", "logbook", "charts", "copilot", "weather", "airports", "settings", "more"]) {
    try {
      await pg.evaluate((r) => { location.hash = "#/" + r; }, r); await sleep(r === "map" ? 9000 : 3500);
      await shot(pg, `${k}-app-${r}`);
      if (r === "map") {
        await pg.evaluate(() => document.querySelector(".map-route-btn")?.click()); await sleep(5000); await shot(pg, `${k}-app-map-route`);
        await pg.evaluate(() => document.querySelector(".map-route-btn")?.click()); await sleep(800);
        // Zoom in on the aircraft
        for (let i = 0; i < 3; i++) { await pg.evaluate(() => document.querySelector('[aria-label="Zoom in"], .map-zoom-in')?.click()); await sleep(900); }
        await sleep(4000); await shot(pg, `${k}-app-map-zoom`);
      }
    } catch (e) { console.log("fail", r, e.message); }
  }
  await pg.close();
}
await b.close();
