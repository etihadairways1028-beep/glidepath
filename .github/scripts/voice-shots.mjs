// Pictures of the cockpit Copilot panel with push-to-talk, taken on real Windows (where the copilot's voice runs):
// the Bridge on a recorded flight, signed in to a throwaway account so the answers are real Glidepath AI.
// Also keeps one spoken reply (the copilot's real Windows voice with the headset sound) as a WAV.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const API = "https://glidepath-accounts.webeyepagesdev.workers.dev";
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const out = join(process.env.OUT ?? tmpdir(), "shots"); mkdirSync(out, { recursive: true });
const j = async (url, init = {}, t) => { const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) } }); return r.json().catch(() => ({})); };
const email = `ci-vshots-${Date.now()}@example.com`, password = "test-password-123";
const su = await j(API + "/auth/signup", { method: "POST", body: JSON.stringify({ email, password, name: "Sam" }) });
const token = su.token;
const dataDir = mkdtempSync(join(tmpdir(), "gp-"));
const bridge = spawn("npx", ["tsx", "src/index.ts", "--adapter", "replay", "--replay", "fixtures/SYNTHETIC-EGLL-EGCC.ndjson", "--speed", "12"], { cwd: join(process.env.REPO, "apps", "bridge"), shell: true, env: { ...process.env, GLIDEPATH_DATA_DIR: dataDir, GLIDEPATH_PC_LINK: "0", GLIDEPATH_APP_MIRROR: "0", GLIDEPATH_AUTO_UPDATE: "0" }, stdio: "inherit" });
const B = "http://localhost:4810";
try {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(B + "/healthz")).ok) break; } catch { /* starting */ } await sleep(1000); }
  console.log("Bridge sign-in:", JSON.stringify(await j(B + "/api/cloud/login", { method: "POST", body: JSON.stringify({ email, password }) })).slice(0, 120));
  await sleep(40000);
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new" });
  const p = await browser.newPage(); await p.setViewport({ width: 440, height: 760, deviceScaleFactor: 2 });
  await p.goto(B + "/copilot", { waitUntil: "domcontentloaded" }); await sleep(4000);
  // Set push-to-talk the way a pilot does at a keyboard: Set PTT, then Ctrl+Shift+T.
  await p.click("#vmore"); await sleep(400);
  await p.click("#learn"); await sleep(1500);
  await p.keyboard.down("Control"); await p.keyboard.down("Shift"); await p.keyboard.press("KeyT"); await p.keyboard.up("Shift"); await p.keyboard.up("Control");
  await sleep(2000);
  console.log("PTT label:", await p.$eval("#pttl", (e) => e.textContent), "| voice:", await p.$eval("#vname", (e) => e.textContent));
  await p.type("#q", "Flaps one"); await p.keyboard.press("Enter"); await sleep(6000);
  await p.type("#q", "How long to go?"); await p.keyboard.press("Enter");
  for (let i = 0; i < 30; i++) { await sleep(500); if (!(await p.evaluate(() => [...document.querySelectorAll(".b.fo")].some((b) => b.textContent === "…")))) break; }
  await sleep(1500);
  await p.screenshot({ path: join(out, "4-panel-voice-settings.png") });
  await p.click("#vmore"); await sleep(500);
  await p.screenshot({ path: join(out, "5-panel-push-to-talk.png") });
  await browser.close();
  // One of the copilot's spoken lines (Windows voice, headset sound), as he says it in the cockpit.
  const vd = join(dataDir, "voice");
  const says = existsSync(vd) ? readdirSync(vd).filter((f) => f.startsWith("say-")).map((f) => join(vd, f)).sort((a, b) => statSync(b).size - statSync(a).size) : [];
  console.log("Spoken lines kept:", says.length);
  if (says[0]) copyFileSync(says[0], join(out, "copilot-voice.wav"));
  if (says.at(-1) && says.length > 1) copyFileSync(says.at(-1), join(out, "copilot-callout.wav"));
} finally {
  bridge.kill();
  if (token) await j(API + "/me", { method: "DELETE" }, token);
}
process.exit(0);
