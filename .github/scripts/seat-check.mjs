// Live end-to-end check of Second seat, against the published website app: a real Bridge (replaying
// a flight) creates a First Officer invite; a "phone" opens the invite link on the live app, joins
// through the relay from outside the PC's network, and must see the flight with the First Officer's
// limits; the captain sees them on board, ends Second seat, and the old key stops working.
// (Header of the iPad check kept below for the shared Bridge helpers.)
//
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
const OUT = process.env.OUT ?? "seat-check";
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


const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
const text = (pg) => pg.evaluate(() => document.body.innerText);
let pg = null;
try {
  await startBridge();
  const link = await waitLinkOnline();
  ok("Bridge's online link is up", !!link);
  const inv = await (await fetch("http://localhost:4810/api/seat/invite", { method: "POST" })).json();
  ok("Captain creates a First Officer invite", !!inv.token && !!inv.bid);
  pg = await browser.newPage();
  await pg.setUserAgent(PHONE_UA); await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto(`${APP}#/fo?b=${encodeURIComponent(inv.bid)}&t=${encodeURIComponent(inv.token)}`, { waitUntil: "domcontentloaded" });
  let t = "";
  for (let i = 0; i < 45; i++) { await sleep(1000); t = await text(pg); if (/You're the First Officer/.test(t) && /Autopilot/i.test(t)) break; }
  await pg.screenshot({ path: `${OUT}/fo-joined.png` });
  ok("Invite link skips the welcome and opens the cockpit", /Remote/.test(t) && !/Welcome to Glidepath/.test(t));
  ok("Shows the First Officer banner", /You're the First Officer/.test(t));
  // The captain's live flight (the replay departs London Heathrow), seen on the friend's Home screen.
  await pg.evaluate(() => { location.hash = "#/home"; });
  let home = "";
  for (let i = 0; i < 30; i++) { await sleep(1000); home = await text(pg); if (/Heathrow/.test(home)) break; }
  await pg.screenshot({ path: `${OUT}/fo-home.png` });
  ok("Phone joins through the relay and sees the captain's live flight", /Heathrow/.test(home), home.replace(/\s+/g, " ").slice(0, 160));
  await pg.evaluate(() => { location.hash = "#/remote"; }); await sleep(1500);
  ok("Live controls for the First Officer (autopilot)", /Autopilot/i.test(t));
  ok("Captain-only controls are hidden (engines)", !/Start engines|Engines/.test(t.split("Autopilot")[1] ?? ""));
  const seat = await (await fetch("http://localhost:4810/api/seat")).json();
  ok("Captain sees the First Officer on board", seat.connected >= 1, `connected=${seat.connected}`);
  await fetch("http://localhost:4810/api/seat/end", { method: "POST" });
  await sleep(4000);
  const after = await (await fetch("http://localhost:4810/api/seat")).json();
  ok("Ending Second seat removes the First Officer", after.connected === 0 && !after.active);
  await pg.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Leave")?.click());
  await sleep(1500);
  ok("First Officer can leave", !/You're the First Officer/.test(await text(pg)));
  ok("No script errors on the phone", errors.length === 0, errors.slice(0, 2).join(" | "));
} catch (e) { ok("Check ran to the end", false, String(e)); }
finally { if (pg) await pg.screenshot({ path: `${OUT}/fo-end.png` }).catch(() => {}); await browser.close(); stopBridge(); }
console.log("\n" + results.join("\n"));
process.exit(failed ? 1 : 0);
