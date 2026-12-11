// Records the Glidepath setup tutorial, frame by frame, from the real website, the real Bridge
// and the real app. Each page's clock is stepped 1/30 s per frame (timers, animation frames, CSS
// animations), so motion is smooth at 4K however long a frame takes to draw.
//
// Env: OUT (work folder), CHROME, SITE (website base), BRIDGE (Bridge base), VIDEO_DIR (this folder),
//      ONLY (comma list of scenes, for tests), SCALE (1 = 4K; 0.5 for quick local tests).
import puppeteer from "puppeteer-core";
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const OUT = process.env.OUT, V = process.env.VIDEO_DIR, SITE = process.env.SITE ?? "http://localhost:8142", BRIDGE = process.env.BRIDGE ?? "http://localhost:4810";
const SCALE = Number(process.env.SCALE ?? 1), ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const FPS = Number(process.env.FPS ?? 30), DT = 1000 / FPS;
const dur = JSON.parse(readFileSync(join(OUT, "vo", "durations.json"), "utf8"));
const LEAD = 0.35, TAIL = 0.6;
const need = (id) => (dur[id] ?? 3) + LEAD + TAIL;

// ---- the stepped clock, put in every page before its own scripts run ----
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
    document.querySelectorAll("video").forEach((v) => { try { v.pause(); } catch {} });
    return now;
  } };
})();`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME, headless: "new",
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--font-render-hinting=none", "--disable-features=CalculateNativeWinOcclusion"],
});
const scenes = [];
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

class Rec {
  constructor(page, kind) { this.page = page; this.kind = kind; this.cx = null; this.cy = null; this.id = null; this.n = 0; }
  begin(id, layout) { this.id = id; this.layout = layout; this.n = 0; this.rec = want(id); this.dir = join(OUT, "frames", id); if (this.rec) { rmSync(this.dir, { recursive: true, force: true }); mkdirSync(this.dir, { recursive: true }); } }
  end() { if (this.rec) scenes.push({ id: this.id, frames: this.n, layout: this.layout }); console.log(`scene ${this.id}: ${this.n} frames${this.rec ? "" : " (played, not recorded)"}`); }
  async frame(fn, arg) {
    await this.page.evaluate((dt, fnSrc, a) => { window.__gpClock && window.__gpClock.advance(dt); if (fnSrc) (0, eval)("(" + fnSrc + ")")(a); }, DT, fn ? fn.toString() : null, arg ?? null);
    // A scene that isn't recorded here (another machine records it) still plays, with its clock, but faster.
    if (!this.rec) { this.n++; if (this.n % 3 === 0) await new Promise((r) => setTimeout(r, 5)); return; }
    await this.page.screenshot({ path: join(this.dir, String(this.n++).padStart(5, "0") + ".jpg"), type: "jpeg", quality: 92 });
  }
  get t() { return this.n / FPS; }
  async hold(sec) { const k = Math.round(sec * FPS); for (let i = 0; i < k; i++) await this.frame(); }
  async until(sec) { while (this.t < sec) await this.frame(); }
  async move(x, y, sec = 0.9) {
    const fx = this.cx ?? x, fy = this.cy ?? y, k = Math.max(1, Math.round(sec * FPS));
    for (let i = 1; i <= k; i++) {
      const e = ease(i / k), px = fx + (x - fx) * e, py = fy + (y - fy) * e;
      await this.frame((a) => window.__gpPointer && window.__gpPointer(a[0], a[1], a[2]), [px, py, false]);
    }
    this.cx = x; this.cy = y;
  }
  async at(sel) { return this.page.evaluate((s) => { const e = typeof s === "string" ? document.querySelector(s) : null; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); }
  /** Move to an element and click it (a real DOM click, with a visible press). */
  async click(sel, sec = 0.9) {
    const p = await this.at(sel); if (!p) throw new Error("No element " + sel + " in " + this.id);
    await this.move(p[0], p[1], sec);
    await this.frame((a) => window.__gpPointer && window.__gpPointer(a[0], a[1], true), [p[0], p[1]]);
    await this.frame((a) => window.__gpPointer && window.__gpPointer(a[0], a[1], true), [p[0], p[1]]);
    await this.page.evaluate((s) => { const e = document.querySelector(s); e && e.click(); }, sel);
    for (let i = 0; i < (this.kind === "ipad" ? 4 : 1); i++) await this.frame((a) => window.__gpPointer && window.__gpPointer(a[0], a[1], false), [p[0], p[1]]);
  }
  async typeInto(sel, text, cps = 14, real = false) {
    const p = await this.at(sel); if (p) { await this.move(p[0], p[1], 0.6); }
    await this.page.evaluate((s) => { const e = document.querySelector(s); e && e.focus(); }, sel);
    const every = Math.max(1, Math.round(FPS / cps));
    for (const ch of text) {
      if (real) await this.page.keyboard.type(ch);
      else await this.page.evaluate((s, c) => { const e = document.querySelector(s); e.value += c; e.dispatchEvent(new Event("input", { bubbles: true })); }, sel, ch);
      for (let i = 0; i < every; i++) await this.frame();
    }
  }
}

/** A pointer drawn in the page: an arrow on the PC, a touch on the iPad. */
async function addPointer(page, kind) {
  await page.evaluate((k) => {
    const d = document.createElement("div");
    d.id = "gp-pointer";
    d.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform";
    d.innerHTML = k === "touch"
      ? '<div style="width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.35);box-shadow:0 0 0 2px rgba(255,255,255,.8),0 4px 14px rgba(0,0,0,.35);transition:none"></div>'
      : '<svg width="24" height="24" viewBox="0 0 24 24" style="display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))"><path d="M4 2.5l15 11.2-6.6.9 3.9 7.3-2.6 1.4-3.9-7.4L4 21z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(d);
    const dot = d.firstElementChild;
    if (k === "touch") d.style.opacity = "0";
    window.__gpPointer = (x, y, down) => {
      d.style.transform = "translate(" + x + "px," + y + "px)";
      if (k === "touch") { d.style.opacity = down ? "1" : String(Math.max(0, (+d.style.opacity || 0) - 0.25)); dot.style.transform = down ? "scale(.8)" : "scale(1)"; }
      else dot.style.transform = down ? "scale(.85)" : "none";
    };
  }, kind);
}

async function open(url, w, h, dpr, before) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr * SCALE });
  await page.evaluateOnNewDocument(SHIM);
  if (before) await before(page);
  page.on("pageerror", (e) => console.log("page error:", String(e).slice(0, 200)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  // Let it load for real (network, fonts, tiles) while its clock moves, before filming.
  for (let i = 0; i < 60; i++) { await page.evaluate((dt) => window.__gpClock && window.__gpClock.advance(dt), 50); await new Promise((r) => setTimeout(r, 50)); }
  await page.evaluate(() => document.fonts && document.fonts.ready);
  return page;
}
const want = (id) => !ONLY.length || ONLY.includes(id);

// ---------------- scenes ----------------
const stagePage = await open("file://" + join(V, "stage.html"), 1600, 900, 2.4);
const S = new Rec(stagePage, "stage");
const stage = (fn, ...a) => stagePage.evaluate(fn, ...a);
await stage(() => { document.getElementById("cur").style.display = "none"; });
// The stage draws its own cursor (#cur), not the page pointer.
await stage(() => { window.__gpPointer = (x, y, down) => { window.stage.cursor(x, y, true); document.getElementById("cur").style.transform += down ? " scale(.85)" : ""; }; });

if (want("intro")) { S.begin("intro", "full"); await stage(() => stage.show("intro")); await S.until(need("intro")); S.end(); }

if (want("download")) {
  const site = await open(SITE + "/", 1440, 720, 2.4);
  await site.evaluate(() => {
    document.addEventListener("click", (e) => { const a = e.target.closest("a[data-download]"); if (a) { e.preventDefault(); e.stopPropagation(); } }, true);
    const t = document.createElement("div");
    t.id = "gp-dl"; t.style.cssText = "position:fixed;right:18px;top:14px;z-index:2147483646;display:flex;gap:14px;align-items:center;padding:14px 18px;border-radius:14px;background:#2B3039;color:#E6EAF2;font:15px Inter,system-ui,sans-serif;box-shadow:0 18px 40px rgba(0,0,0,.45);opacity:0;transform:translateY(-10px);transition:opacity .35s,transform .45s";
    t.innerHTML = '<div style="width:40px;height:40px;border-radius:10px;background:#2F86F6;display:grid;place-items:center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></div><div><b style="display:block">GlidepathBridge-Setup.exe</b><span style="opacity:.6;font-size:13px">99 MB · Done</span></div>';
    document.body.appendChild(t);
  });
  await addPointer(site, "arrow");
  const R = new Rec(site, "web"); R.begin("download", "web"); R.cx = 900; R.cy = 420;
  await R.hold(1.2);
  const target = await site.evaluate(() => { const d = document.getElementById("download"); return d ? d.getBoundingClientRect().top + scrollY - 60 : 3000; });
  const k = Math.round(2.4 * FPS); const y0 = await site.evaluate(() => scrollY);
  for (let i = 1; i <= k; i++) await R.frame((a) => scrollTo(0, a), y0 + (target - y0) * ease(i / k));
  await R.hold(0.3);
  await R.click("#download a[data-download]", 1.1);
  await R.frame(() => { const t = document.getElementById("gp-dl"); t.style.opacity = "1"; t.style.transform = "none"; });
  await R.until(need("download")); R.end();
  await site.close();
}

if (want("install")) {
  S.begin("install", "full");
  await stage(() => { stage.show("install"); });
  S.cx = 800; S.cy = 600; await S.frame((a) => window.__gpPointer(a[0], a[1]), [800, 600]);
  await S.frame(() => stage.on("dl")); await S.hold(0.6);
  await S.move(...(await stage(() => stage.center("open"))), 0.8);
  await S.frame(() => stage.press("open")); await S.hold(0.15); await S.frame(() => { stage.press("open", false); stage.on("dl", false); });
  await S.hold(0.3); await S.frame(() => stage.on("ss")); await S.hold(1.0);
  await S.frame(() => stage.hi("s1")); await S.move(...(await stage(() => stage.center("b1"))), 0.7);
  await S.frame(() => stage.press("b1")); await S.hold(0.15); await S.frame(() => stage.press("b1", false)); await S.hold(0.8);
  await S.frame(() => { stage.hi("s1", false); stage.hi("s2"); }); await S.move(...(await stage(() => stage.center("b2"))), 0.6);
  await S.frame(() => stage.press("b2")); await S.hold(0.15); await S.frame(() => stage.press("b2", false)); await S.hold(0.4);
  await S.frame(() => stage.on("ss", false)); await S.hold(0.35);
  await S.frame(() => stage.on("inst")); await S.hold(0.3); await S.frame(() => stage.bar(100)); await S.hold(2.6);
  await S.frame(() => { stage.done(); document.getElementById("pin").classList.add("on"); });
  await S.until(need("install")); S.end();
}

// ---- the Bridge app on the PC ----
const bridgeWants = ["account", "network", "finish", "tray"].some(want);
let winshot = null;
if (bridgeWants) {
  let signedIn = false;
  const bridge = await open(BRIDGE + "/bridge?shell=1", 1080, 780, 2.4, async (p) => {
    await p.setRequestInterception(true);
    p.on("request", async (r) => {
      const u = r.url();
      if (u.endsWith("/api/bridge/signup")) { signedIn = true; return r.respond({ contentType: "application/json", body: JSON.stringify({ signedIn: true, email: "alex@example.com", name: "Alex", online: true, error: null, devices: 0 }) }); }
      if (u.endsWith("/api/bridge/network")) return r.respond({ contentType: "application/json", body: JSON.stringify({ adapters: [{ name: "Wi-Fi", address: "192.168.1.24", kind: "wifi" }], ssid: "HomeNet", devices: 6, firewall: "open", lanListening: true }) });
      if (u.endsWith("/api/addons")) return r.respond({ contentType: "application/json", body: JSON.stringify([{ name: "Fenix EFB and MCDU", up: false }, { name: "GSX Remote", up: true }, { name: "FlyByWire SimBridge", up: false }]) });
      if (u.endsWith("/api/bridge/options") && r.method() === "POST") return r.respond({ contentType: "application/json", body: JSON.stringify({ setupDone: true, openAppOnStart: false, startWithWindows: true }) });
      if (u.endsWith("/api/bridge/state")) {
        try {
          const j = await fetch(u).then((x) => x.json());
          j.startWithWindows = j.startWithWindows ?? false;
          if (signedIn) { j.cloud = { signedIn: true, email: "alex@example.com", name: "Alex", online: true, error: null, devices: 0 }; j.sim.flying = true; }
          return r.respond({ contentType: "application/json", body: JSON.stringify(j) });
        } catch { return r.continue(); }
      }
      return r.continue();
    });
  });
  // The desktop app's window buttons (drawn by Windows next to the Bridge's own title bar).
  await bridge.evaluate(() => {
    const c = document.createElement("div");
    c.style.cssText = "position:fixed;right:0;top:0;z-index:2147483640;display:flex;color:#C9D2E0";
    const g = (d) => '<span style="width:46px;height:36px;display:grid;place-items:center"><svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3">' + d + "</svg></span>";
    c.innerHTML = g('<path d="M1 6h10"/>') + g('<rect x="1.5" y="1.5" width="9" height="9"/>') + g('<path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/>');
    document.body.appendChild(c);
  });
  await addPointer(bridge, "arrow");
  const B = new Rec(bridge, "desk"); B.cx = 700; B.cy = 560;
  B.begin("account", "desk");
  await B.hold(0.9);
  await B.click('[data-v="welcome"] [data-go="account"]', 1.0); await B.hold(1.0);
  await B.click('.seg button[data-mode="up"]', 0.8); await B.hold(0.3);
  await B.typeInto("#a-name", "Alex", 12);
  await B.typeInto("#a-email", "alex@example.com", 22);
  await B.typeInto("#a-pw", "flywithme24", 22);
  await B.click("#a-go", 0.7);
  await B.until(need("account")); B.end();
  B.begin("network", "desk");
  // The Bridge moves to Network by itself after signing in.
  await B.hold(4.2);
  await B.click('[data-v="network"] .foot .btn.primary', 0.9);
  await B.until(need("network")); B.end();
  B.begin("finish", "desk");
  await B.hold(0.8);
  await B.click('[data-v="how"] [data-go="extras"]', 0.9); await B.hold(1.0);
  if (await bridge.evaluate(() => { const r = document.getElementById("o-boot"); return !!r && !r.closest(".opt").hidden; })) { await B.click("#o-boot", 0.8); await B.hold(0.6); }
  await B.click("#finish", 0.9);
  await B.until(need("finish")); B.end();
  // A picture of the window for the "close it" scene.
  winshot = join(V, "winshot.png");
  await bridge.evaluate(() => { const p = document.getElementById("gp-pointer"); if (p) p.style.display = "none"; });
  await bridge.screenshot({ path: winshot, type: "png" });
  await bridge.close();
}

if (want("tray")) {
  await stage(() => { document.getElementById("winimg").src = "winshot.png?" + Date.now(); });
  await new Promise((r) => setTimeout(r, 400));
  S.begin("tray", "full");
  await stage(() => stage.show("tray"));
  S.cx = 1100; S.cy = 420; await S.frame((a) => window.__gpPointer(a[0], a[1]), [1100, 420]);
  await S.hold(1.2);
  await S.move(...(await stage(() => stage.center("wx"))), 1.0);
  await S.frame(() => stage.cls("wx", "hot")); await S.hold(0.25);
  await S.frame(() => stage.cls("winshot", "gone")); await S.hold(0.8);
  await S.frame(() => { stage.on("toast"); stage.cls("trayic", "bump"); }); await S.hold(0.5); await S.frame(() => stage.cls("trayic", "bump", false));
  await S.move(1180, 640, 1.2);
  await S.until(need("tray")); S.end();
}

if (want("ipadcard")) { S.begin("ipadcard", "full"); await stage(() => { stage.show("ipadcard"); document.getElementById("cur").style.display = "none"; }); await S.until(need("ipadcard")); S.end(); }

// ---- the app on the iPad ----
if (["ipadopen", "signin", "live"].some(want)) {
  const app = await open(BRIDGE + "/app/#/home", 1180, 820, 2.2, async (p) => {
    await p.evaluateOnNewDocument(() => { try { localStorage.setItem("glidepath.welcomed", "1"); localStorage.setItem("glidepath.theme", "dark"); } catch {} });
    await p.setUserAgent("Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1");
    await p.setRequestInterception(true);
    p.on("request", (r) => {
      const u = r.url();
      // The account service: a sample account (nothing is created or signed in for real).
      if (r.method() === "OPTIONS" && /(\/acct\/|workers\.dev\/|\/auth\/)/.test(u)) return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
      if (/\/auth\/login$/.test(u)) return r.respond({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ token: "sample-token", user: { id: "u-sample", email: "alex@example.com", display_name: "Alex", monthly_email: false } }) });
      if (/\/auth\/me$/.test(u)) return r.respond({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ user: { id: "u-sample", email: "alex@example.com", display_name: "Alex", monthly_email: false } }) });
      if (/(\/acct\/|workers\.dev\/)/.test(u)) { if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } }); return r.respond({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: "{}" }); }
      return r.continue();
    });
  });
  await app.evaluate(() => {
    const s = document.createElement("style");
    s.textContent = ".install-card{display:none!important}#gp-url{position:fixed;left:50%;top:16px;transform:translate(-50%,-20px);opacity:0;z-index:2147483645;display:flex;align-items:center;gap:10px;padding:12px 22px;border-radius:16px;background:rgba(242,242,247,.96);color:#1C1C1E;font:600 17px -apple-system,Inter,system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.35);transition:opacity .4s,transform .5s cubic-bezier(.2,.8,.2,1)}#gp-url.on{opacity:1;transform:translate(-50%,0)}" +
      "#gp-a2h{position:fixed;left:50%;bottom:26px;transform:translate(-50%,30px);opacity:0;z-index:2147483645;display:flex;align-items:center;gap:18px;padding:16px 22px;border-radius:20px;background:rgba(28,30,36,.94);color:#F5F6F8;font:600 18px Inter,system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.12);transition:opacity .45s,transform .55s cubic-bezier(.2,.8,.2,1)}#gp-a2h.on{opacity:1;transform:translate(-50%,0)}" +
      "#gp-a2h .k{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.1)}#gp-a2h svg{width:22px;height:22px;stroke:#0A84FF;stroke-width:2.2;fill:none}" +
      "#gp-tile{display:grid;justify-items:center;gap:6px;font-size:13px;opacity:0;transform:scale(.4);transition:opacity .4s,transform .6s cubic-bezier(.2,.9,.3,1.4)}#gp-tile.on{opacity:1;transform:none}#gp-tile img{width:58px;height:58px;border-radius:14px}";
    document.head.appendChild(s);
    const u = document.createElement("div"); u.id = "gp-url";
    u.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6E6E73" stroke-width="2.4"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span id="gp-urlt"></span>';
    document.body.appendChild(u);
    const a = document.createElement("div"); a.id = "gp-a2h";
    a.innerHTML = '<span>In Safari, tap</span><span class="k"><svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8"/></svg>Share</span><span>then</span><span class="k"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>Add to Home Screen</span><div id="gp-tile"><img src="/app/icons/apple-touch-icon.png"><span>Glidepath</span></div>';
    document.body.appendChild(a);
  });
  await addPointer(app, "touch");
  const A = new Rec(app, "ipad"); A.cx = 590; A.cy = 600;
  if (want("ipadopen") || want("signin") || want("live")) {
    A.begin("ipadopen", "ipad");
    await A.frame(() => document.getElementById("gp-url").classList.add("on")); await A.hold(0.4);
    const url = "glidepath-ad9.pages.dev/app";
    for (let i = 1; i <= url.length; i++) { await A.frame((t) => { document.getElementById("gp-urlt").textContent = t; }, url.slice(0, i)); await A.frame(); }
    await A.hold(1.4);
    await A.frame(() => document.getElementById("gp-a2h").classList.add("on")); await A.hold(1.6);
    await A.frame(() => document.getElementById("gp-tile").classList.add("on"));
    await A.until(need("ipadopen") - 0.6);
    await A.frame(() => { document.getElementById("gp-a2h").classList.remove("on"); document.getElementById("gp-url").classList.remove("on"); });
    await A.until(need("ipadopen")); A.end();
    A.begin("signin", "ipad");
    await A.hold(0.5);
    await A.click(".signin-gate input[type=email]", 0.8);
    await A.typeInto(".signin-gate input[type=email]", "alex@example.com", 22, true);
    await A.click(".signin-gate input[type=password]", 0.6);
    await A.typeInto(".signin-gate input[type=password]", "flywithme24", 22, true);
    await A.click(".signin-gate .gate-go", 0.7);
    await A.until(need("signin")); A.end();
    A.begin("live", "ipad");
    await A.hold(Math.max(3, need("live") * 0.45));
    const mapSel = await app.evaluate(() => { const a = [...document.querySelectorAll("nav.side .nav-a, .tabbar a, nav a")].find((x) => /\bMap\b/.test(x.textContent || "")); if (!a) return null; a.setAttribute("data-gp-map", "1"); return '[data-gp-map="1"]'; });
    if (mapSel) await A.click(mapSel, 0.9);
    await A.until(need("live")); A.end();
  }
  await app.close();
}

if (want("outro")) { S.begin("outro", "full"); await stage(() => { stage.show("outro"); document.getElementById("cur").style.display = "none"; }); await S.until(need("outro")); S.end(); }

writeFileSync(join(OUT, "scenes.json"), JSON.stringify(scenes, null, 1));
await browser.close();
