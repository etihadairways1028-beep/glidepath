// Crash check for the 3D aircraft: Command Centre map in 3D, then the full map in 3D (live site, real tiles).
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
const SITE = process.env.SITE || "https://glidepath-ad9.pages.dev";
const TAG = process.env.TAG || "now";
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [];
const pg = await b.newPage(); await pg.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 2 });
pg.on("pageerror", (e) => errs.push(`PAGEERROR ${e.stack || e.message}`));
pg.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(`${m.type()} ${m.text()}`); });
await pg.evaluateOnNewDocument(() => {
  window.__errs = [];
  addEventListener("error", (e) => window.__errs.push("onerror: " + e.message + " | " + (e.error && e.error.stack)), true);
  addEventListener("unhandledrejection", (e) => window.__errs.push("rejection: " + (e.reason && (e.reason.stack || e.reason))));
});
const step = async (name, js, wait) => { if (js) await pg.evaluate(js); await sleep(wait); await pg.screenshot({ path: `${out}/${TAG}-${name}.jpg`, type: "jpeg", quality: 70 }); errs.push(`--- after ${name}: root children ${await pg.evaluate("document.getElementById('root').childElementCount")}`); };
await pg.goto(SITE + "/app/?demo=1#/home", { waitUntil: "networkidle2", timeout: 60000 });
await step("home", null, 20000);
await step("cc3d", "document.querySelector('.cc-map .gp-seg button')?.click()", 9000);
await step("map2d", "location.hash='#/map'", 8000);
await step("map3d", "document.querySelector('.map3d')?.click()", 10000);
errs.push("window errors:\n" + (await pg.evaluate("(window.__errs||[]).join('\\n\\n')")));
writeFileSync(`${out}/errors-${TAG}.txt`, errs.join("\n\n"));
await b.close();
