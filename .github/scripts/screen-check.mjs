// Live screen on Windows: start the Bridge (replay), ask for /api/screen with and without the "sim"
// (Notepad) open, minimized, and check real JPEG pictures come back, and how fast.
import { spawn, execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const sleep = (t) => new Promise((r) => setTimeout(r, t));
let failed = false;
const ok = (name, pass, detail = "") => { console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); if (!pass) failed = true; };
const dataDir = mkdtempSync(join(tmpdir(), "gp-"));
const bridge = spawn("npx", ["tsx", "src/index.ts", "--adapter", "replay", "--replay", "fixtures/SYNTHETIC-EGLL-EGCC.ndjson", "--speed", "3"], { cwd: "apps/bridge", shell: true, env: { ...process.env, GLIDEPATH_DATA_DIR: dataDir } });
bridge.stdout.on("data", (d) => process.stdout.write("[bridge] " + d)); bridge.stderr.on("data", (d) => process.stdout.write("[bridge] " + d));
const B = "http://127.0.0.1:4810";
for (let i = 0; i < 90; i++) { try { if ((await fetch(B + "/healthz")).ok) break; } catch { /* starting */ } await sleep(1000); }
const shot = async (q = "") => { const t0 = Date.now(); const r = await fetch(B + "/api/screen" + q); const buf = Buffer.from(await r.arrayBuffer()); return { status: r.status, ct: r.headers.get("content-type"), buf, ms: Date.now() - t0 }; };
try {
  execSync("taskkill /IM notepad.exe /F", { stdio: "ignore" });
} catch { /* none running */ }
try {
let r = await shot();
ok("Says when the sim isn't open", r.status === 409 && /isn't open/.test(r.buf.toString()), r.buf.toString().slice(0, 100));
const np = spawn("notepad.exe", [], { detached: true, stdio: "ignore" });
await sleep(4000);
r = await shot("?w=800&q=60");
const jpeg = r.buf[0] === 0xff && r.buf[1] === 0xd8;
ok("Captures the sim window as a JPEG", r.status === 200 && r.ct === "image/jpeg" && jpeg && r.buf.length > 1000, `${r.status} ${r.ct} ${r.buf.length} bytes, first ${r.ms} ms`);
// JPEG size from the SOF marker
const dims = (b) => { for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) return null; const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + len; } return null; };
const d = jpeg ? dims(r.buf) : null;
ok("Scaled to the width asked for (at most 800 px)", !!d && d.w <= 800 && d.w > 100, d ? `${d.w}×${d.h}` : "no size");
const times = [];
for (let i = 0; i < 10; i++) { await sleep(150); const s = await shot("?w=1280&q=62"); if (s.status === 200) times.push(s.ms); }
const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
ok("Keeps up for a live picture (10 in a row)", times.length === 10 && avg < 700, `${times.length}/10, average ${Math.round(avg)} ms each`);
// Not all black: the window has real pixels
const big = await shot("?w=1280&q=62");
const uniq = new Set(); for (let i = 600; i < big.buf.length; i += 97) uniq.add(big.buf[i]);
ok("The picture isn't blank", uniq.size > 40, `${uniq.size} distinct byte values sampled`);
// Minimized
execSync(`powershell -NoProfile -Command "$sig='[DllImport(\\"user32.dll\\")] public static extern bool ShowWindow(IntPtr h,int c);'; $t=Add-Type -MemberDefinition $sig -Name W -Namespace X -PassThru; $p=Get-Process notepad | ?{ $_.MainWindowHandle -ne 0 } | select -First 1; [void]$t::ShowWindow($p.MainWindowHandle,6)"`);
await sleep(1500);
r = await shot("?w=640");
ok("Says when the sim is minimized", r.status === 409 && /minimized/.test(r.buf.toString()), r.buf.toString().slice(0, 100));
// A First Officer's key can't watch the screen
const inv = await (await fetch(B + "/api/seat/invite", { method: "POST" })).json().catch(() => ({}));
if (inv.token) {
  const f = await fetch(B + "/api/screen?token=" + encodeURIComponent(inv.token), { headers: { Origin: "https://glidepath-ad9.pages.dev" } });
  ok("A First Officer can't see the live screen (captain only)", f.status === 403, String(f.status));
} else ok("Second seat invite for the FO test", true, "skipped: no online link in this check");
} catch (e) { ok("Check ran to the end", false, String(e)); }
try { execSync(`taskkill /PID ${bridge.pid} /T /F`, { stdio: "ignore" }); } catch { /* gone */ }
try { execSync("taskkill /IM notepad.exe /F", { stdio: "ignore" }); } catch { /* gone */ }
process.exit(failed ? 1 : 0);
