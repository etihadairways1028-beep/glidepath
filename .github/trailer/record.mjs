// Films the Glidepath trailer frame by frame: the stage page (trailer/stage.html) with the real app
// (its built-in demo flight) and the real Glidepath Bridge window inside it. Every page's clock is
// stepped 1/30 s per frame, so motion is exact at 4K however long a frame takes to draw.
//
// Env: OUT (work folder), CHROME, SITE (stage + app + assets, default http://localhost:8142),
//      BRIDGE (default http://localhost:4810), ONLY (comma list of shot ids), SCALE (1 = 4K).
import puppeteer from "puppeteer-core";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = process.env.OUT, SITE = process.env.SITE ?? "http://localhost:8142", BRIDGE = process.env.BRIDGE ?? "http://localhost:4810";
const SCALE = Number(process.env.SCALE ?? 1), ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const FPS = 30, DT = 1000 / FPS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the stepped clock, put in every page and frame before its own scripts run ----
const SHIM = `(() => {
  if (window.__gpClock) return;
  let now = 0; const t0 = Date.now(); const RD = Date;
  const timers = new Map(); let tid = 1; const rafs = new Map(); let rid = 1;
  function D(...a) { return a.length ? new RD(...a) : new RD(t0 + now); }
  D.prototype = RD.prototype; D.now = () => t0 + now; D.parse = RD.parse; D.UTC = RD.UTC;
  window.Date = D; performance.now = () => now;
  window.setTimeout = (fn, ms = 0, ...args) => { const id = tid++; timers.set(id, { t: now + Math.max(0, +ms || 0), fn, args }); return id; };
  window.setInterval = (fn, ms = 0, ...args) => { const id = tid++; const iv = Math.max(4, +ms || 0); timers.set(id, { t: now + iv, fn, args, iv }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = rid++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  const run = (f, a) => { try { typeof f === "function" ? f(...a) : 0; } catch (e) { console.error(e); } };
  window.__gpClock = { advance(ms) {
    const end = now + ms; let guard = 0;
    for (;;) {
      let pick = null;
      for (const [id, t] of timers) if (t.t <= end && (!pick || t.t < pick[1].t)) pick = [id, t];
      if (!pick || ++guard > 4000) break;
      const [id, t] = pick; now = Math.max(now, t.t);
      if (t.iv) t.t += t.iv; else timers.delete(id);
      run(t.fn, t.args);
    }
    now = end;
    const cbs = [...rafs.values()]; rafs.clear(); for (const f of cbs) run(f, [now]);
    for (const a of document.getAnimations()) {
      try { if (a.__gp === undefined) { a.__gp = now - (a.currentTime || 0); a.pause(); } a.currentTime = now - a.__gp; } catch {}
    }
    return now;
  } };
})();`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME, headless: "new",
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--font-render-hinting=none", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 2.4 * SCALE });
await page.evaluateOnNewDocument(SHIM);
await page.evaluateOnNewDocument(() => { try { if (location.port === "8142") { localStorage.setItem("glidepath.welcomed", "1"); localStorage.removeItem("glidepath.tour"); } } catch {} });
page.on("pageerror", (e) => console.log("page error:", e.message));

// ---- the Bridge window, signed in, with a copilot exchange to show ----
let coT = 0;
await page.setRequestInterception(true);
page.on("request", async (r) => {
  const u = r.url();
  const json = (b) => r.respond({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(b) });
  try {
    if (u.startsWith(BRIDGE)) {
      if (u.includes("/api/bridge/state")) {
        const j = await fetch(u).then((x) => x.json());
        j.cloud = { signedIn: true, email: "alex@example.com", name: "Alex", online: true, error: null, devices: 1 };
        j.setupDone = true; j.devices = 1; if (j.sim) j.sim.flying = true;
        return json(j);
      }
      if (u.includes("/api/bridge/devices")) return json({ devices: [{ name: "Alex's iPad", kind: "ipad", via: "Wi-Fi", route: "Live map", since: Date.now() - 600_000 }] });
      if (u.includes("/api/copilot/voice")) return json({ settings: { ptt: "joy:0:3", mode: "hold", speak: true, callouts: true, headset: true, voiceName: "" }, pttLabel: "Yoke · button 4", voices: ["Microsoft Ryan", "Microsoft Sonia", "Microsoft Guy"], using: "Microsoft Ryan", supported: true, canBind: true });
      if (u.includes("/api/copilot/state")) {
        const s = coT < .6 ? "idle" : coT < 2.0 ? "listening" : coT < 2.5 ? "thinking" : coT < 3.6 ? "speaking" : "idle";
        const turn = coT >= 2.5 ? { n: 1, heard: "Set heading two seven zero and climb to flight level two four zero.", reply: "Heading two seven zero, climbing flight level two four zero." } : { n: 0 };
        return json({ voice: { state: s, turn, error: null }, line: "EGLL → EGCC · climbing through 9,400 ft" });
      }
    }
  } catch { /* fall through */ }
  return r.continue();
});

await page.goto(`${SITE}/trailer/stage.html`, { waitUntil: "domcontentloaded" });
const counts = JSON.parse(readFileSync(join(OUT, "footage", "count.json"), "utf8"));
await page.evaluate((c) => { window.FOOT = c; }, counts);
const shots = await page.evaluate(() => window.SHOTS);
const want = (id) => !ONLY.length || ONLY.includes(id);
const mine = shots.filter((s) => want(s.id));
const usesApp = mine.some((s) => s.kind === "ipad" || s.kind === "full");
const usesBridge = mine.some((s) => s.kind === "pc");

/** Move every page's clock on by ms (the stage, the app and the Bridge, and anything they embed). */
async function tick(ms) {
  for (const f of page.frames()) { try { await f.evaluate((d) => window.__gpClock && window.__gpClock.advance(d), ms); } catch { /* frame navigating */ } }
}
/** Let pages load and settle in real time while their clocks barely move (maps fetch tiles meanwhile). */
async function settle(realMs, stepMs = 4) { const end = Date.now() + realMs; while (Date.now() < end) { await tick(stepMs); await sleep(60); } }
const appFrame = () => page.frames().find((f) => f.url().includes("/app/"));
const bridgeFrame = () => page.frames().find((f) => f.url().startsWith(BRIDGE));

if (usesApp) {
  await page.evaluate((u) => { document.getElementById("app").src = u; }, `${SITE}/app/?demo=1#/home`);
  // boot: let the app's own timers run (demo flight starts, screens load)
  for (let i = 0; i < 80; i++) { await tick(50); await sleep(50); }
}
if (usesBridge) {
  await page.evaluate((u) => { document.getElementById("bridge").src = u; }, `${BRIDGE}/bridge?shell=1`);
  for (let i = 0; i < 60; i++) { await tick(50); await sleep(50); }
}

let threeD = false;
const done = [];
for (const s of mine) {
  // ---- put the app or the Bridge where the shot needs it ----
  if (s.route) {
    const f = appFrame();
    await f.evaluate((s) => {
      const d = window.__gpDemo; if (d) { d.speed(s.speed ?? 6); d.seek(s.seek ?? 0); }
      location.hash = "#/" + s.route;
    }, s);
    await settle(1500);
    if (s.route === "map" && !!s.map3d !== threeD) {
      await f.evaluate(() => document.querySelector("button.map3d")?.click());
      threeD = !!s.map3d;
    }
    await settle(Number(process.env.SETTLE ?? 3500));
  }
  if (s.page) {
    const f = bridgeFrame();
    await f.evaluate((p) => document.querySelector(`[data-p="${p}"]`)?.click(), s.page);
    await settle(1200, 30);
  }
  await page.evaluate((id) => window.T.set(id, 0), s.id);

  // ---- film it ----
  const dir = join(OUT, "frames", s.id);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const n = Math.round(s.dur * FPS);
  for (let i = 0; i < n; i++) {
    coT = s.page === "p-copilot" ? i / FPS : 0;
    await tick(DT);
    await page.evaluate((id, t) => window.T.set(id, t), s.id, i / FPS);
    // SAMPLE=1 (local checks): only the middle and last frame of each shot are kept.
    if (process.env.SAMPLE && i !== Math.floor(n / 2) && i !== n - 1) continue;
    await page.screenshot({ path: join(dir, String(i).padStart(5, "0") + ".jpg"), type: "jpeg", quality: 92 });
    if (i % 30 === 0) console.log(`${s.id}: frame ${i}/${n}`);
  }
  done.push({ id: s.id, frames: n, start: s.start });
  console.log(`shot ${s.id}: ${n} frames`);
}
writeFileSync(join(OUT, `shots-${ONLY.join("_") || "all"}.json`), JSON.stringify(done));
await browser.close();
