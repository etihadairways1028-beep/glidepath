// Renders og.html into a 1200x630 JPEG: node tools/og/capture.mjs <base-url> <out.jpg> [kind] [opts-json] [ms...]
import puppeteer from "puppeteer-core";
const [base = "http://localhost:8141", out = "og2.jpg", kind = "team", opts = '{"y0":118,"ltr":true}', ...times] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const pg = await b.newPage(); await pg.setViewport({ width: 1200, height: 630 });
pg.on("pageerror", (e) => console.log("ERR", e.message));
await pg.goto(base + "/og.html", { waitUntil: "networkidle0" }); await sleep(800);
await pg.evaluate((k, o) => window.gpAirshow(k, JSON.parse(o)), kind, opts);
let t = 0, i = 0;
for (const ms of (times.length ? times : ["6000"]).map(Number)) { await sleep(ms - t); t = ms; await pg.screenshot({ path: times.length > 1 ? out.replace(".jpg", "-" + i++ + ".jpg") : out, type: "jpeg", quality: 90 }); }
await b.close();
