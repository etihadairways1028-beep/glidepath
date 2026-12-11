/**
 * Glidepath Bridge, the desktop app.
 *
 * The Bridge engine (the same code as before: sim connection, account link, flights, add-ons)
 * runs in a background process; this app gives it a proper window, an icon by the clock,
 * one-click install and silent updates. Closing the window keeps the Bridge running so your
 * iPad stays connected; Quit (tray or Settings) stops it.
 */
const { app, BrowserWindow, Tray, Menu, utilityProcess, nativeImage, shell, Notification, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const PORT = Number(process.env.GLIDEPATH_PORT || 4810);
const BASE = `http://localhost:${PORT}`;
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, "build");
const ICON = app.isPackaged ? path.join(process.resourcesPath, "icon.ico") : path.join(__dirname, "icon.ico");
const background = process.argv.includes("--background");
const SNAP = process.env.GP_SNAPSHOT_DIR || ""; // tests: save pictures of the window, then quit

app.setAppUserModelId("com.glidepath.bridge");
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, appWin = null, tray = null, engine = null;
let quitting = false, restarting = false, crashes = 0, toldTray = false;

function engineArgs() {
  // Anything given to the app (e.g. --adapter replay for the demo) goes to the engine.
  const pass = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => a !== "--background" && !a.startsWith("--inspect") && a !== ".");
  return ["--no-open", ...pass];
}

/** Installed with the installer (so updates can install themselves), not run from the zip. */
function installed() {
  try { return app.isPackaged && fs.readdirSync(path.dirname(app.getPath("exe"))).some((f) => /^Uninstall .*\.exe$/i.test(f)); } catch { return false; }
}

function startEngine() {
  const main = path.join(RES, "bridge", "glidepath-bridge.cjs");
  engine = utilityProcess.fork(main, engineArgs(), {
    serviceName: "Glidepath Bridge engine",
    stdio: "ignore",
    env: { ...process.env, GLIDEPATH_APP_DIR: path.join(RES, "web"), GLIDEPATH_SHELL: "desktop", GLIDEPATH_DEMO_DIR: path.join(RES, "demo"), GLIDEPATH_INSTALLED: installed() ? "1" : "0" },
  });
  engine.on("message", (m) => {
    if (!m || typeof m !== "object") return;
    if (m.type === "open") openUrl(m.url);
    if (m.type === "relaunch") { restarting = true; engine.kill(); }
  });
  engine.on("exit", (code) => {
    engine = null;
    if (quitting) return app.exit(0);
    if (restarting) { restarting = false; return setTimeout(startEngine, 800); }
    if (code === 0) { quitting = true; return app.quit(); } // Quit from the Bridge's Settings
    if (++crashes <= 3) return setTimeout(startEngine, 1500 * crashes);
    dialog.showErrorBox("Glidepath Bridge", "The Bridge stopped unexpectedly. Open Glidepath Bridge again from the Start menu. If it keeps happening, send the files from the Bridge's Activity page.");
    quitting = true; app.quit();
  });
}

async function waitForEngine(ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(`${BASE}/healthz`, { signal: AbortSignal.timeout(1500) }); if (r.ok) return true; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function external(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(BASE + "/app")) { openUrl(url); return { action: "deny" }; }
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (e, url) => {
    if (url.startsWith(BASE)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 780, minWidth: 880, minHeight: 620,
    title: "Glidepath Bridge", icon: ICON, show: false, backgroundColor: "#0B0D11",
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#0B0D11", symbolColor: "#C9D2E0", height: 36 },
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.setMenu(null);
  external(win.webContents);
  void win.loadFile(path.join(__dirname, "splash.html"));
  win.once("ready-to-show", () => { if (!background || SNAP) win.show(); });
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!toldTray && Notification.isSupported()) {
      toldTray = true;
      new Notification({ title: "Glidepath Bridge is still running", body: "Your iPad stays connected. Find the Bridge by the clock; right-click it to quit.", icon: ICON, silent: true }).show();
    }
  });
}

function showWindow() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function openUrl(url) {
  if (url.includes("/bridge")) return showWindow();
  if (appWin && !appWin.isDestroyed()) { appWin.show(); appWin.focus(); return; }
  appWin = new BrowserWindow({ width: 1320, height: 880, minWidth: 900, minHeight: 600, title: "Glidepath", icon: ICON, backgroundColor: "#040913", autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true } });
  appWin.setMenu(null);
  external(appWin.webContents);
  void appWin.loadURL(url);
  appWin.on("closed", () => { appWin = null; });
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON));
  tray.setToolTip("Glidepath Bridge");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Glidepath Bridge", click: showWindow },
    { label: "Open Glidepath", click: () => openUrl(`${BASE}/app/`) },
    { type: "separator" },
    { label: "Quit Glidepath Bridge", click: quit },
  ]));
  tray.on("click", showWindow);
}

function quit() {
  quitting = true;
  if (engine) { try { engine.postMessage({ type: "quit" }); } catch { /* gone */ } setTimeout(() => { try { engine?.kill(); } catch { /* gone */ } app.exit(0); }, 4000); }
  else app.exit(0);
}

async function snapshots() {
  // Test hook: wait for live data, then save pictures of each page and quit.
  fs.mkdirSync(SNAP, { recursive: true });
  const wc = win.webContents, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(9000);
  const save = async (name) => fs.writeFileSync(path.join(SNAP, name + ".png"), (await wc.capturePage()).toPNG());
  await save("1-window");
  for (const p of ["p-overview", "p-devices", "p-network", "p-addons", "p-activity", "p-settings"]) {
    await wc.executeJavaScript(`(function(){var b=document.querySelector('[data-p="${p}"]');if(b)b.click();return !!b})()`);
    await wait(2500); await save(p);
  }
  fs.writeFileSync(path.join(SNAP, "ok.txt"), "window ok\n");
  quit();
}

app.on("second-instance", (_e, argv) => { if (!argv.includes("--background")) showWindow(); });
app.on("window-all-closed", () => { /* keep running by the clock */ });
app.on("before-quit", () => { quitting = true; });

/** An older Bridge (before the desktop app) may still be running: ask it to close so this one can start. */
async function stopOldBridge() {
  const alive = () => fetch(`${BASE}/healthz`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok).catch(() => false);
  if (!(await alive())) return true;
  try { await fetch(`${BASE}/api/bridge/quit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(3000) }); } catch { /* older still */ }
  for (let i = 0; i < 24; i++) { await new Promise((r) => setTimeout(r, 500)); if (!(await alive())) return true; }
  return false;
}

app.whenReady().then(async () => {
  createTray();
  createWindow();
  if (!(await stopOldBridge())) {
    dialog.showErrorBox("Glidepath Bridge", "An older Glidepath Bridge is still running. Close it (Task Manager → Glidepath Bridge → End task), then open Glidepath Bridge again.");
    return quit();
  }
  startEngine();
  const up = await waitForEngine();
  if (!up) {
    void win.webContents.executeJavaScript(`document.getElementById("m").textContent="The Bridge is taking longer than usual to start…"`);
    if (!(await waitForEngine(60000))) { dialog.showErrorBox("Glidepath Bridge", "The Bridge couldn't start. Restart the PC and open Glidepath Bridge again."); return quit(); }
  }
  await win.loadURL(`${BASE}/bridge?shell=1`);
  if (SNAP) void snapshots();
});
