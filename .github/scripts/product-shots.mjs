// Real screenshots of the live app (demo flight, real map tiles) for the website's product previews.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const SITE = process.env.SITE || "https://glidepath-ad9.pages.dev";
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
// Hide pop-ups with CSS only: removing nodes React owns would break the app (that's what crashed an earlier run).
const close = (pg) => pg.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); if (!document.getElementById("shot-css")) { const st = document.createElement("style"); st.id = "shot-css"; st.textContent = ".gs-stack, .wn-sheet, .wn-back { display: none !important; }"; document.head.appendChild(st); } });
const shot = async (pg, name, q = 86) => { await close(pg); await sleep(400); await pg.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: q }); console.log("shot", name); };
async function run(name, vp, ua, steps) {
  const pg = await b.newPage(); await pg.setViewport(vp);
  if (ua) await pg.setUserAgent(ua);
  await pg.goto(SITE + "/app/?demo=1#/home", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(45000); // the demo flight climbs out
  for (const [hash, label, extra] of steps) {
    try {
      await pg.evaluate((h) => { location.hash = h; }, hash); await sleep(6000);
      if (extra) { await pg.evaluate(extra); await sleep(7000); }
      await shot(pg, `${name}-${label}`);
    } catch (e) { console.log("fail", label, e.message); }
  }
  await pg.close();
}
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
await run("desk", { width: 1600, height: 1000, deviceScaleFactor: 2 }, null, [
  ["#/home", "home"], ["#/home", "home3d", "document.querySelector('.cc-map .gp-seg button')?.click()"],
  ["#/map", "map"], ["#/map", "map3d", "document.querySelector('.map3d')?.click()"], ["#/flight", "flight"], ["#/copilot", "copilot"], ["#/checklists", "checklists"], ["#/weather", "weather"], ["#/logbook", "logbook"], ["#/remote", "remote"]]);
await run("ipad", { width: 1366, height: 1024, deviceScaleFactor: 2 }, null, [["#/home", "home"], ["#/map", "map"]]);
await run("phone", { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, PHONE, [["#/home", "home"], ["#/map", "map"], ["#/flight", "flight"]]);
await b.close();
