// Tests the Glidepath Bridge desktop app on Windows: the app starts its engine and window,
// shows live data on every page, the installer needs no admin, installs for this user and
// opens the app. Pictures and results go to OUT.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = process.env.OUT; mkdirSync(OUT, { recursive: true });
const R = { ok: true, checks: [] };
const check = (name, pass, info) => { R.checks.push({ name, pass: !!pass, info }); if (!pass) R.ok = false; console.log(`${pass ? "PASS" : "FAIL"} ${name}`, info ?? ""); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (cmd) => execFileSync("powershell.exe", ["-NoProfile", "-Command", cmd], { encoding: "utf8" }).trim();
const q = (s) => s.replace(/'/g, "''");
const rel = join(process.cwd(), "bridge-desktop", "release");
const unpacked = join(rel, "win-unpacked", "GlidepathBridge.exe");
const health = () => fetch("http://localhost:4810/healthz", { signal: AbortSignal.timeout(1500) }).then((r) => r.ok).catch(() => false);

try {
  check("App built", existsSync(unpacked), unpacked);
  const pe = readFileSync(unpacked); const off = pe.readUInt32LE(0x3c);
  check("No console window", pe.readUInt16LE(off + 24 + 68) === 2);
  // 1. The app itself, with the demo flight, taking pictures of each page.
  const snap = join(OUT, "pages");
  const demo = join(rel, "win-unpacked", "resources", "demo", "SYNTHETIC-EGLL-EGCC.ndjson");
  const pid = ps(`$env:GP_SNAPSHOT_DIR='${q(snap)}'; $env:GLIDEPATH_UPDATES='0'; (Start-Process -FilePath '${q(unpacked)}' -ArgumentList '--adapter','replay','--replay','"${q(demo)}"','--speed','20' -PassThru).Id`);
  let up = false; for (let i = 0; i < 60 && !up; i++) { up = await health(); if (!up) await sleep(1000); }
  check("Engine starts inside the app", up);
  // The demo flight starts playing a moment after the engine is up.
  let st = null;
  for (let i = 0; i < 20; i++) { st = await fetch("http://localhost:4810/api/bridge/live").then((r) => r.json()).catch((e) => ({ error: String(e) })); if (st?.sim === "connected") break; await sleep(1000); }
  check("Live flight data", st.sim === "connected", st);
  const ns = ps("netstat -ano -p tcp | Select-String ':4810 ' | Out-String");
  check("No firewall pop-up (this PC only until you opt in)", /127\.0\.0\.1:4810/.test(ns) && !/0\.0\.0\.0:4810/.test(ns), ns.trim().split("\n")[0]);
  let done = false; for (let i = 0; i < 90 && !done; i++) { done = existsSync(join(snap, "ok.txt")); if (!done) await sleep(1000); }
  check("Window shows every page", done && ["p-overview", "p-devices", "p-network", "p-addons", "p-activity", "p-settings"].every((p) => existsSync(join(snap, p + ".png"))));
  await sleep(5000);
  check("Quits cleanly (engine stopped too)", !(await health()));
  try { ps(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`); } catch { /* already gone */ }
  // 2. The installer.
  const setup = join(rel, "GlidepathBridge-Setup.exe");
  const man = readFileSync(setup).toString("latin1");
  const lvl = (man.match(/level="[A-Za-z]+"/) ?? [])[0];
  check("Installer needs no admin prompt", lvl === 'level="asInvoker"', lvl);
  // Wait for the installer only (it opens the app, which keeps running).
  ps(`$p = Start-Process -FilePath '${q(setup)}' -ArgumentList '/S' -PassThru; [void]$p.WaitForExit(180000)`);
  const progs = join(process.env.LOCALAPPDATA, "Programs");
  const inst = readdirSync(progs).map((d) => join(progs, d, "GlidepathBridge.exe")).find((f) => existsSync(f) && readdirSync(dirname(f)).some((x) => /^Uninstall .*\.exe$/i.test(x)));
  check("Installs for this user", !!inst, inst ?? readdirSync(progs));
  check("Start menu shortcut", existsSync(join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Glidepath Bridge.lnk")));
  const desktop = ps("[Environment]::GetFolderPath('Desktop')").trim();
  const startLnk = join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Glidepath Bridge.lnk");
  const deskLnk = join(desktop, "Glidepath Bridge.lnk");
  const listed = () => /Glidepath Bridge/.test(ps("Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | ForEach-Object { $_.DisplayName } | Out-String"));
  check("Desktop shortcut", existsSync(deskLnk), deskLnk);
  check("Listed in Windows Settings > Apps", listed());
  let started = false; for (let i = 0; i < 40 && !started; i++) { started = await health(); if (!started) await sleep(1000); }
  check("Opens by itself after a silent install (how updates finish)", started);
  const ver = await fetch("http://localhost:4810/api/update").then((r) => r.json()).catch(() => null);
  check("Updates can install themselves", ver?.canInstall === true, ver);
  // 3. An update, exactly as the Bridge runs it: the same installer, silent, while the Bridge is running.
  ps(`$p = Start-Process -FilePath '${q(setup)}' -ArgumentList '/S','/UPDATE' -PassThru; [void]$p.WaitForExit(180000)`);
  await sleep(3000);
  check("After an update: still installed", !!inst && existsSync(inst), inst);
  check("After an update: Start menu shortcut", existsSync(startLnk));
  check("After an update: desktop shortcut", existsSync(deskLnk));
  check("After an update: listed in Apps", listed());
  let back = false; for (let i = 0; i < 40 && !back; i++) { back = await health(); if (!back) await sleep(1000); }
  check("After an update: opens again by itself", back);
  const run = ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue).'GlidepathBridge' | Out-String").trim();
  const runExe = (run.match(/"([^"]+\.exe)"/) ?? [])[1];
  check("Start-with-Windows entry points at the installed app (if set)", !run || (!!runExe && existsSync(runExe)), run);
  try { ps("Stop-Process -Name GlidepathBridge -Force -ErrorAction SilentlyContinue"); } catch { /* none */ }
} catch (e) { check("Run", false, String(e?.stack ?? e)); }
writeFileSync(join(OUT, "results.json"), JSON.stringify(R, null, 2));
process.exit(R.ok ? 0 : 1);
