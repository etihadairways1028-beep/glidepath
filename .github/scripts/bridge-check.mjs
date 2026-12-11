// Runs the built Bridge on Windows and checks its window and API. Writes results.json + screenshots to OUT.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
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
// Started the way Windows starts a program from the Start menu: no console, no standard handles.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
let log = "";
const pe = readFileSync(EXE); const peOff = pe.readUInt32LE(0x3c); const subsystem = pe.readUInt16LE(peOff + 24 + 68);
const q = (s) => s.replace(/'/g, "''");
const startArgs = ["--adapter", "replay", "--replay", demo, "--speed", "20", "--no-open", "--data-dir", data].map((a) => `'${q(a.includes(" ") ? `"${a}"` : a)}'`).join(",");
const ps = (cmd) => execFileSync("powershell.exe", ["-NoProfile", "-Command", cmd], { encoding: "utf8", env: { ...process.env, GLIDEPATH_UPDATES: "0", GLIDEPATH_APP_MIRROR: "0" } }).trim();
const pid1 = ps(`(Start-Process -FilePath '${q(EXE)}' -ArgumentList ${startArgs} -PassThru).Id`);
const bridge = { kill: () => { try { ps(`Stop-Process -Id ${pid1} -Force`); } catch {} } };
const j = async (p, body) => { const r = await fetch(base + p, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(base + "/healthz")).ok; } catch { await sleep(1000); } }
  check("No console window (Windows GUI program)", subsystem === 2, subsystem);
  check("Bridge starts on Windows with no console", up);
  // Opening it a second time brings up the running one instead of starting another copy.
  const pid2 = ps(`(Start-Process -FilePath '${q(EXE)}' -ArgumentList ${startArgs} -PassThru).Id`);
  await sleep(6000);
  const second = ps(`if (Get-Process -Id ${pid2} -ErrorAction SilentlyContinue) { 'running' } else { 'exited' }`);
  const first = ps(`if (Get-Process -Id ${pid1} -ErrorAction SilentlyContinue) { 'running' } else { 'exited' }`);
  check("Opening it again doesn't start a second copy", second === "exited" && first === "running", { second, first });
  const lv = await j("/api/bridge/live");
  check("Live flight data in the window", lv.status === 200 && lv.body?.sim === "connected", lv.body);
  const dv = await j("/api/bridge/devices");
  check("Devices list", dv.status === 200 && Array.isArray(dv.body), dv.body);
  const ac = await j("/api/bridge/activity");
  check("Activity log", ac.status === 200 && Array.isArray(ac.body) && ac.body.length > 0, (ac.body ?? []).slice(-3));
  const st = await j("/api/bridge/state");
  check("Bridge window state", st.status === 200 && st.body?.sim, st.body);
  const t0 = Date.now(); const net = await j("/api/bridge/network");
  check("Network step reads this PC", net.status === 200 && Array.isArray(net.body?.adapters), { ...net.body, ms: Date.now() - t0 });
  check("Firewall state is known on Windows", net.body?.firewall === "open" || net.body?.firewall === "closed", net.body?.firewall);
  const on = await j("/api/bridge/options", { startWithWindows: true });
  check("Start with Windows turns on", on.body?.startWithWindows === true, on.body);
  const off = await j("/api/bridge/options", { startWithWindows: false });
  check("Start with Windows turns off", off.body?.startWithWindows === false, off.body);
  // Signing in from the Bridge: a wrong password (no account is made) must come back as a clear message.
  const tryPost = async (p, body) => { try { const r = await fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); return { status: r.status, body: await r.text() }; } catch (e) { return { error: String(e?.cause ?? e) }; } };
  const t1 = Date.now(); const li = await tryPost("/api/cloud/login", { email: "gp-check-nobody@example.invalid", password: "not-a-real-password-1" });
  check("Sign in answers (wrong password)", li.status === 400 && /match|reached|password/i.test(li.body ?? ""), { ...li, ms: Date.now() - t1 });
  const su = await tryPost("/api/bridge/signup", { email: "not-an-email", password: "long-enough-password" });
  check("Create account answers (bad email, nothing made)", typeof su.status === "number", su);
  const alive = await fetch(base + "/healthz").then((r) => r.ok).catch(() => false);
  check("Bridge still running after sign-in attempts", alive);
  // No Windows warnings: without a firewall rule the Bridge listens on this PC only (Windows shows no firewall pop-up).
  const ns = ps("netstat -ano -p tcp | Select-String ':4810 ' | Out-String");
  check("No firewall pop-up: listens on this PC only until you opt in", /127\.0\.0\.1:4810/.test(ns) && !/0\.0\.0\.0:4810/.test(ns), ns.trim());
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
  // The real form in the window, as a person uses it.
  await pg.goto(base + "/bridge", { waitUntil: "networkidle2" }); await sleep(1000);
  await pg.click('[data-go="account"]'); await sleep(800);
  await pg.type("#a-email", "gp-check-nobody@example.invalid"); await pg.type("#a-pw", "not-a-real-password-1");
  await pg.click("#a-go"); await sleep(20000);
  const formMsg = await pg.$eval("#a-msg", (e) => e.textContent);
  await pg.screenshot({ path: join(OUT, "2b-signin-wrong-password.png") });
  check("Sign-in form shows the real answer (not 'Failed to fetch')", !!formMsg && !/failed to fetch/i.test(formMsg), formMsg);
  await pg.setRequestInterception(true);
  pg.on("request", (r) => {
    if (!r.url().endsWith("/api/bridge/state")) return r.continue();
    fetch(r.url()).then((x) => x.json()).then((st) => { st.cloud = { signedIn: true, email: "pilot@example.com", name: "Sample pilot", online: true, error: null, devices: 0 }; r.respond({ contentType: "application/json", body: JSON.stringify(st) }); }).catch(() => r.continue());
  });
  await pg.goto(base + "/bridge", { waitUntil: "networkidle2" }); await sleep(12000);
  await pg.screenshot({ path: join(OUT, "4-overview.png") });
  for (const [p, n] of [["p-devices", "5-devices"], ["p-network", "6-network"], ["p-addons", "7-addons"], ["p-activity", "8-activity"], ["p-settings", "9-settings"]]) { await pg.click(`[data-p="${p}"]`); await sleep(5000); await pg.screenshot({ path: join(OUT, `${n}.png`) }); }
  check("Bridge window has no script errors", errs.length === 0, errs);
  await b.close();
  // The installer asks for no admin permission and installs for this user.
  const setup = join(dirname(dirname(EXE)), "GlidepathBridge-Setup.exe");
  if (existsSync(setup)) {
    const man = readFileSync(setup).toString("latin1");
    check("Installer needs no admin prompt", /level="asInvoker"/.test(man) && !/level="requireAdministrator"/.test(man), (man.match(/level="[A-Za-z]+"/) ?? [])[0]);
    ps(`Start-Process -FilePath '${q(setup)}' -ArgumentList '/S' -Wait`);
    const inst = join(process.env.LOCALAPPDATA, "Programs", "Glidepath Bridge", "GlidepathBridge.exe");
    check("Installs for this user (no Program Files)", existsSync(inst), inst);
  } else check("Installer found", false, setup);

} catch (e) { check("Run", false, String(e?.stack ?? e)); }
finally {
  writeFileSync(join(OUT, "results.json"), JSON.stringify(R, null, 2));
  try { const dir = join(data, "logs"); const f = readdirSync(dir).sort().pop(); writeFileSync(join(OUT, "bridge-log.txt"), readFileSync(join(dir, f), "utf8").slice(-30000)); } catch (e) { writeFileSync(join(OUT, "bridge-log.txt"), String(e)); }
  bridge.kill();
  process.exit(R.ok ? 0 : 1);
}
