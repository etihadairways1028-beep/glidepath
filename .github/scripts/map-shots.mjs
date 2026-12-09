// The live app's map page (demo flight) with real map tiles, for designing the map.
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
const SITE = process.env.SITE || "https://glidepath-ad9.pages.dev";
const TAG = process.env.TAG || "now";
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [];
const DEV = { i: { width: 1366, height: 1024, deviceScaleFactor: 1 }, p: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const shot = async (pg, name) => { await pg.screenshot({ path: `${out}/${TAG}-${name}.jpg`, type: "jpeg", quality: 74 }); console.log("shot", name); };
for (const [k, vp] of Object.entries(DEV)) {
  const pg = await b.newPage(); await pg.setViewport(vp);
  pg.on("pageerror", (e) => errs.push(`[${k}] PAGEERROR ${e.stack || e.message}`));
  pg.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(`[${k}] ${m.type()} ${m.text()}`); });
  if (k === "p") await pg.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1");
  await pg.goto(SITE + "/app/?demo=1#/map", { waitUntil: "networkidle2", timeout: 60000 }); await sleep(12000);
  for (const th of ["dark", "light"]) {
    try {
      await pg.evaluate((th) => { document.documentElement.dataset.theme = th; }, th); await sleep(2500);
      await shot(pg, `${k}-${th}-2d`);
      if (th === "dark") {
        for (let i = 0; i < 3; i++) { await pg.evaluate(() => document.querySelector('[aria-label="Zoom in"]')?.click()); await sleep(900); }
        await sleep(5000); await shot(pg, `${k}-${th}-zoom`);
        await pg.evaluate(() => document.querySelector(".map3d")?.click()); await sleep(9000); await shot(pg, `${k}-${th}-3d`);
        await pg.evaluate(() => document.querySelector(".map3d")?.click()); await sleep(2000);
        await pg.evaluate(() => document.querySelector(".map-route-btn")?.click()); await sleep(4000); await shot(pg, `${k}-${th}-route`);
        await pg.evaluate(() => document.querySelector(".map-route-btn")?.click()); await sleep(800);
      }
    } catch (e) { console.log("fail", th, e.message); }
  }
  await pg.close();
}
writeFileSync(`${out}/errors-${TAG}.txt`, errs.join("\n\n") || "no errors");
await b.close();
