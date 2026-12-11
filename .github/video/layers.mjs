// Draws the still layers (desktop, browser, iPad) once, at 3840x2160. Env: OUT, CHROME, VIDEO_DIR.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.env.OUT, "layers"); mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--hide-scrollbars"] });
const p = await b.newPage(); await p.setViewport({ width: 3840, height: 2160, deviceScaleFactor: 1 });
for (const l of ["desk-bg", "web-bg", "ipad-bg", "ipad-fg"]) {
  await p.goto("file://" + join(process.env.VIDEO_DIR, "layers.html") + "?layer=" + l, { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready); await new Promise((r) => setTimeout(r, 300));
  await p.screenshot({ path: join(OUT, l + ".png"), omitBackground: l.endsWith("-fg") });
  console.log("layer", l);
}
await b.close();
