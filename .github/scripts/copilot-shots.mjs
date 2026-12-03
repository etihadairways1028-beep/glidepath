// Screenshots of Glidepath Copilot for the pilot: the Copilot page the MSFS panel shows (Bridge on a
// recorded flight, signed in to a throwaway account so Glidepath AI answers for real), and the same
// conversation in the published app on an iPad-sized screen, plus the copilot settings.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const API = "https://glidepath-accounts.webeyepagesdev.workers.dev", APP = "https://glidepath-ad9.pages.dev/app/";
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const j = async (url, init = {}, t) => { const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) } }); return r.json().catch(() => ({})); };
const email = `ci-shots-${Date.now()}@example.com`, password = "test-password-123";
const su = await j(API + "/auth/signup", { method: "POST", body: JSON.stringify({ email, password, name: "Sam" }) });
const token = su.token, user = su.user;
const dataDir = mkdtempSync(join(tmpdir(), "gp-"));
const bridge = spawn("npx", ["tsx", "src/index.ts", "--adapter", "replay", "--replay", "fixtures/SYNTHETIC-EGLL-EGCC.ndjson", "--speed", "12"], { cwd: process.env.REPO + "/apps/bridge", env: { ...process.env, GLIDEPATH_DATA_DIR: dataDir, GLIDEPATH_PC_LINK: "0", GLIDEPATH_APP_MIRROR: "0", GLIDEPATH_AUTO_UPDATE: "0" }, stdio: "inherit" });
const B = "http://localhost:4810";
try {
  for (let i = 0; i < 90; i++) { try { if ((await fetch(B + "/healthz")).ok) break; } catch { /* starting */ } await sleep(1000); }
  console.log("Bridge sign-in:", JSON.stringify(await j(B + "/api/cloud/login", { method: "POST", body: JSON.stringify({ email, password }) })).slice(0, 120));
  await sleep(45000); // let the recorded flight get airborne
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
  // 1. The cockpit panel's page, panel-sized
  const p = await browser.newPage(); await p.setViewport({ width: 440, height: 680, deviceScaleFactor: 2 });
  await p.goto(B + "/copilot", { waitUntil: "domcontentloaded" }); await sleep(3000);
  const ask = async (pg, sel, q, wait = 14000) => { await pg.type(sel, q); await pg.keyboard.press("Enter"); for (let i = 0; i < wait / 500; i++) { await sleep(500); const busy = await pg.evaluate(() => [...document.querySelectorAll(".b.fo")].some((b) => b.textContent === "…")); if (!busy) break; } await sleep(800); };
  await ask(p, "#q", "How's the flight going?");
  await ask(p, "#q", "What should I check before top of descent?");
  await p.screenshot({ path: `${out}/1-cockpit-panel.png` });
  // 2. The same conversation on an iPad (published app), signed in to the same account
  const ip = await browser.newPage(); await ip.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2 });
  await ip.evaluateOnNewDocument((acc, tok) => {
    localStorage.setItem("gp.accounts", JSON.stringify([acc])); localStorage.setItem("gp.activeAccount", JSON.stringify(acc.slot));
    localStorage.setItem("gp-auth-" + acc.slot, JSON.stringify(tok)); localStorage.setItem("glidepath.welcomed", "1");
    window.GP_AIRSHOW_FIRST = 9e9;
  }, { slot: "s1", userId: user.id, email, name: "Sam" }, token);
  await ip.goto(APP + "#/copilot", { waitUntil: "domcontentloaded" }); await sleep(9000);
  await ip.screenshot({ path: `${out}/2-ipad-same-conversation.png` });
  // 3. Copilot settings: the First Officer with hands, and "Like a real FO"
  await ip.evaluate(() => { const s = JSON.parse(localStorage.getItem("glidepath.settings") || "{}"); s.firstOfficer = true; localStorage.setItem("glidepath.settings", JSON.stringify(s)); });
  await ip.reload({ waitUntil: "domcontentloaded" }); await sleep(7000);
  const found = await ip.evaluate(() => { const el = [...document.querySelectorAll("b")].find((b) => b.textContent.trim() === "Like a real FO"); if (!el) return false; el.scrollIntoView({ block: "center" }); return true; });
  console.log("Like a real FO found:", found);
  await sleep(1200);
  await ip.screenshot({ path: `${out}/3-copilot-settings.png` });
  await browser.close();
} finally {
  bridge.kill("SIGTERM");
  if (token) await j(API + "/me", { method: "DELETE" }, token);
}
