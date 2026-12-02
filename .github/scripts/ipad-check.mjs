// Live end-to-end check of the iPad flow, against the published website app:
//   a real Bridge starts (replaying a flight), an "iPad" (Chrome with an iPad's identity) opens
//   glidepath-ad9.pages.dev/app, pairs with the 6-digit code through the relay, sees the flight,
//   then the Bridge is closed and the app is reopened, online and fully offline. Finally the
//   Bridge starts again and the app must reconnect on its own. Also checks that typing the PC's
//   address in Settings keeps you on the website version.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const APP = process.env.APP ?? "https://glidepath-ad9.pages.dev/app/";
const OUT = process.env.OUT ?? "ipad-check";
mkdirSync(OUT, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), "gp-"));
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const results = [];
let failed = false;
const ok = (name, pass, detail = "") => { results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); if (!pass) failed = true; console.log(results.at(-1)); };

/* ---------- the Bridge ---------- */
let bridge = null, code = null;
function startBridge() {
  return new Promise((resolve, reject) => {
    bridge = spawn("npx", ["tsx", "src/index.ts", "--adapter", "replay", "--replay", "fixtures/SYNTHETIC-EGLL-EGCC.ndjson", "--speed", "3"], {
      cwd: "apps/bridge", detached: true, env: { ...process.env, GLIDEPATH_DATA_DIR: dataDir, HOME: dataDir },
    });
    const onData = (d) => {
      const s = String(d); process.stdout.write("[bridge] " + s);
      const m = /Type this code:\s+(\d{3}) (\d{3})/.exec(s);
      if (m) { code = m[1] + m[2]; resolve(); }
    };
    bridge.stdout.on("data", onData); bridge.stderr.on("data", onData);
    setTimeout(() => reject(new Error("Bridge didn't print a pairing code")), 90000);
  });
}
function stopBridge() { try { process.kill(-bridge.pid, "SIGTERM"); } catch { /* gone */ } bridge = null; }
async function waitLinkOnline() {
  for (let i = 0; i < 60; i++) {
    try { const j = await (await fetch("http://localhost:4810/api/pclink")).json(); if (j.online) return j; } catch { /* starting */ }
    await sleep(1000);
  }
  return null;
}

/* ---------- the "iPad" ---------- */
const IPAD_UA = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
async function ipad() {
  const ctx = await browser.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setUserAgent(IPAD_UA);
  await pg.setViewport({ width: 1180, height: 820, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  pg.errors = []; pg.on("pageerror", (e) => pg.errors.push(e.message));
  return { ctx, pg };
}
const text = (pg) => pg.evaluate(() => document.body?.innerText.replace(/\s+/g, " ") ?? "");
const shot = (pg, n) => pg.screenshot({ path: join(OUT, `${n}.jpg`), type: "jpeg", quality: 70 });
async function waitText(pg, re, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (re.test(await text(pg).catch(() => ""))) return true; await sleep(1000); } return false; }
async function open(pg) {
  const r = await pg.goto(APP, { waitUntil: "domcontentloaded", timeout: 30000 }).then(() => "ok").catch((e) => e.message);
  await sleep(4000);
  // first visit: skip the account question
  await pg.evaluate(() => { const b = [...document.querySelectorAll("button,a")].find((e) => (e.textContent.trim().startsWith("Skip, I'll look around myself") || e.textContent.trim().startsWith("Continue without an account"))); b?.click(); });
  await sleep(1500);
  return r;
}

try {
  await startBridge();
  ok("Bridge starts and shows a code", !!code, code ? `${code.slice(0, 3)} ***` : "");
  const link = await waitLinkOnline();
  ok("Bridge's online link is up", !!link);

  const { pg } = await ipad();
  ok("Website app opens", (await open(pg)) === "ok");
  const ver = await pg.evaluate(async () => { const r = await fetch("version.json", { cache: "no-store" }).catch(() => null); return r && r.ok ? (await r.text()).slice(0, 80) : null; });
  console.log("version.json:", ver);

  // pair with the code, the way an iPad on another network would (through the relay)
  await pg.evaluate(() => { location.hash = "#/home"; }); await sleep(1500);
  const hasForm = await pg.$("input.pair-code");
  ok("Home shows the 6-digit code box", !!hasForm);
  if (hasForm) {
    await pg.type("input.pair-code", code);
    await pg.evaluate(() => document.querySelector(".pair-form button.btn.primary")?.click());
  }
  const paired = await waitText(pg, /EGLL|EGCC/, 60000);
  await shot(pg, "1-paired");
  ok("Pairs by code and shows the live flight", paired, (await text(pg)).slice(0, 120));
  const s1 = await pg.evaluate(() => JSON.parse(localStorage.getItem("glidepath.settings") || "{}"));
  ok("Paired through the relay, not a PC address", !!s1.pcRelay && !s1.bridgeUrl, `pcRelay=${!!s1.pcRelay} bridgeUrl=${s1.bridgeUrl || "-"}`);
  ok("Service worker controls the page (offline copy)", await pg.evaluate(async () => { await navigator.serviceWorker?.ready; return !!navigator.serviceWorker?.controller || !!(await navigator.serviceWorker?.getRegistration()); }));
  await pg.evaluate(() => { location.hash = "#/settings"; }); await sleep(2000);
  const about = await pg.evaluate(() => document.body.textContent.replace(/\s+/g, " "));
  ok("Settings says this is the website version", /This copy\s*Website version/.test(about), (/This copy[^.]*/.exec(about) || [""])[0]);
  ok("Running build 1.8.3 or newer", /build 1\.(8\.[3-9]|9|\d{2})/.test(about), (/build [\d.]+/.exec(about) || [""])[0]);

  // close the Bridge, then reopen the app
  stopBridge();
  await sleep(15000);
  const r2 = await pg.goto(APP, { waitUntil: "domcontentloaded", timeout: 30000 }).then(() => "ok").catch((e) => e.message);
  await sleep(6000);
  const t2 = await text(pg);
  await shot(pg, "2-bridge-closed");
  ok("Reopens with the Bridge closed", r2 === "ok" && /Glidepath/.test(t2) && t2.length > 200, t2.slice(0, 100));
  ok("Says the PC can't be reached (not blank, not stuck)", /unreachable|can't reach|Couldn't reach|isn't running|offline/i.test(t2));
  for (const s of ["logbook", "charts", "settings"]) {
    await pg.evaluate((s) => { location.hash = "#/" + s; }, s); await sleep(1500);
    const m = await pg.evaluate(() => (document.querySelector("main")?.innerText || "").trim().length);
    ok(`  ${s} screen still works`, m > 20);
  }

  // no internet at all: must open from the saved copy
  await pg.setOfflineMode(true);
  const r3 = await pg.goto(APP, { waitUntil: "domcontentloaded", timeout: 30000 }).then(() => "ok").catch((e) => e.message);
  await sleep(5000);
  const t3 = await text(pg).catch(() => "");
  await shot(pg, "3-offline");
  ok("Opens with no internet (saved copy)", r3 === "ok" && /Glidepath/.test(t3) && t3.length > 200, r3 === "ok" ? t3.slice(0, 80) : r3);
  await pg.setOfflineMode(false);

  // the Bridge comes back: the app reconnects by itself, no code, no reload
  await pg.goto(APP, { waitUntil: "domcontentloaded" }); await sleep(3000);
  await startBridge();
  await waitLinkOnline();
  const back = await waitText(pg, /EGLL|EGCC/, 90000);
  await shot(pg, "4-reconnected");
  ok("Reconnects by itself when the Bridge starts again", back);
  ok("No script errors on the iPad", pg.errors.length === 0, pg.errors.slice(0, 2).join(" | "));
  stopBridge();

  // typing the PC's address in Settings stays on the website version
  const { pg: p2 } = await ipad();
  await open(p2);
  await p2.evaluate(() => { location.hash = "#/settings"; }); await sleep(1500);
  const set = async (sel, v) => { await p2.$eval(sel, (i) => { i.focus(); i.select(); }); await p2.keyboard.press("Backspace"); await p2.type(sel, v); };
  await set("#b-url", "http://192.168.1.20:4810"); await set("#b-tok", "test-key");
  await p2.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Connect")?.click());
  await sleep(2500);
  const href = await p2.evaluate(() => location.href);
  const saved = await p2.evaluate(() => JSON.parse(localStorage.getItem("glidepath.settings") || "{}").bridgeUrl);
  ok("Typing a PC address stays on the website", href.startsWith(APP.replace(/\/app\/$/, "")) && /local-ip\.sh/.test(saved || ""), `${href} -> ${saved}`);

  // the new briefing tools and Windy, on the live site
  const { pg: p3 } = await ipad();
  await open(p3);
  const cloud = await p3.evaluate(async () => { try { const j = await (await fetch("../cloud.json", { cache: "no-store" })).json(); return j.api || (j.apis && j.apis[0]) || null; } catch { return null; } });
  if (cloud) {
    const r = await fetch(`${cloud}/simbrief/ofp?user=!!`); const j = await r.json().catch(() => ({}));
    ok("Cloud OFP service is live", r.status === 400 && typeof j.error === "string", `${r.status} ${j.error ?? ""}`);
  } else ok("Cloud OFP service is live", false, "no cloud.json");
  await p3.evaluate(() => { location.hash = "#/briefing"; }); await sleep(2000);
  ok("Briefing screen opens", /Briefing/.test(await text(p3)) && /OFP/.test(await text(p3)));
  await p3.evaluate(() => [...document.querySelectorAll(".seg button")].find((x) => x.textContent === "Fuel receipt")?.click()); await sleep(800);
  ok("  Fuel receipt says nothing was loaded (no invented numbers)", /No fuel loaded yet/.test(await text(p3)));
  await p3.evaluate(() => { location.hash = "#/weather"; }); await sleep(2500);
  await p3.evaluate(() => document.querySelector(".wx-windy")?.scrollIntoView()); await sleep(9000);
  const windy = p3.frames().find((fr) => fr.url().includes("embed.windy.com"));
  const wlen = windy ? await windy.evaluate(() => document.body?.innerHTML.length ?? 0).catch(() => -1) : 0;
  await shot(p3, "5-weather-windy");
  ok("Windy weather map loads", !!windy && wlen > 500, windy ? `content ${wlen}` : "no Windy frame");
  ok("No script errors (briefing, weather)", p3.errors.length === 0, p3.errors.slice(0, 2).join(" | "));
} catch (e) {
  ok("Check ran to the end", false, e.message);
} finally {
  if (bridge) stopBridge();
  await browser.close();
  console.log("\n" + results.join("\n"));
  process.exit(failed ? 1 : 0);
}
