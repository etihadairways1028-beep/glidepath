// Runs the built Bridge on Windows and checks its window and API. Writes results.json + screenshots to OUT.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import puppeteer from "puppeteer-core";

const EXE = process.env.EXE, OUT = process.env.OUT;
mkdirSync(OUT, { recursive: true });
const R = { ok: true, checks: [] };
const check = (name, pass, info) => { R.checks.push({ name, pass: !!pass, info }); if (!pass) R.ok = false; console.log(`${pass ? "PASS" : "FAIL"} ${name}`, info ?? ""); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = "http://localhost:4810";
const data = join(OUT, "..", "bd");
const demo = join(dirname(EXE), "demo", "SYNTHETIC-EGLL-EGCC.ndjson");
const bridge = spawn(EXE, ["--adapter", "replay", "--replay", demo, "--speed", "20", "--no-open", "--data-dir", data], { env: { ...process.env, GLIDEPATH_UPDATES: "0", GLIDEPATH_APP_MIRROR: "0" }, stdio: ["ignore", "pipe", "pipe"] });
bridge.on("error", (e) => { log += String(e); });
let log = ""; bridge.stdout.on("data", (d) => { log += d; }); bridge.stderr.on("data", (d) => { log += d; });
const j = async (p, body) => { const r = await fetch(base + p, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(base + "/healthz")).ok; } catch { await sleep(1000); } }
  check("Bridge starts on Windows", up);
  const st = await j("/api/bridge/state");
  check("Bridge window state", st.status === 200 && st.body?.sim, st.body);
  const t0 = Date.now(); const net = await j("/api/bridge/network");
  check("Network step reads this PC", net.status === 200 && Array.isArray(net.body?.adapters), { ...net.body, ms: Date.now() - t0 });
  check("Firewall state is known on Windows", net.body?.firewall === "open" || net.body?.firewall === "closed", net.body?.firewall);
  const on = await j("/api/bridge/options", { startWithWindows: true });
  check("Start with Windows turns on", on.body?.startWithWindows === true, on.body);
  const off = await j("/api/bridge/options", { startWithWindows: false });
  check("Start with Windows turns off", off.body?.startWithWindows === false, off.body);
  const relay = await fetch(base + "/api/bridge/state", { headers: { "x-glidepath-relay": "1" } });
  check("Window API refused for devices off the PC", relay.status === 403, relay.status);
  const site = await fetch(base + "/api/bridge/state", { headers: { Origin: "https://example.com" } });
  check("Window API refused for websites", site.status === 403, site.status);
  const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find((p) => existsSync(p));
  const b = await puppeteer.launch({ executablePath: edge, headless: true, args: ["--no-first-run"] });
  const pg = await b.newPage(); await pg.setViewport({ width: 1060, height: 760, deviceScaleFactor: 1.5 });
  const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(base + "/bridge", { waitUntil: "networkidle2" }); await sleep(1500);
  await pg.screenshot({ path: join(OUT, "1-welcome.png") });
  await pg.click('[data-go="account"]'); await sleep(1200); await pg.screenshot({ path: join(OUT, "2-account.png") });
  await pg.evaluate(() => document.querySelector('[data-v="network"]') && (window.__go = 1));
  // The network step is shown after sign-in; open it directly to see the real Windows readout.
  await pg.evaluate(() => { document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.getAttribute("data-v") === "network")); document.getElementById("n-rescan").click(); });
  await sleep(5000); await pg.screenshot({ path: join(OUT, "3-network-real-windows.png") });
  check("Bridge window has no script errors", errs.length === 0, errs);
  await b.close();
} catch (e) { check("Run", false, String(e?.stack ?? e)); }
finally {
  writeFileSync(join(OUT, "results.json"), JSON.stringify(R, null, 2));
  writeFileSync(join(OUT, "bridge-log.txt"), log);
  bridge.kill();
  process.exit(R.ok ? 0 : 1);
}
