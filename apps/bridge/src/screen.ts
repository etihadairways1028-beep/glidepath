/**
 * Live screen: the Bridge itself captures the MSFS window and hands out JPEG pictures, so a device can
 * watch the sim with nothing else open on the PC. It only runs while someone is watching (it stops 20 s
 * after the last picture was asked for), and it captures just the simulator's window, not the desktop.
 *
 * Windows only: one long-running PowerShell process uses .NET (System.Drawing) to copy the window's
 * area of the screen, scale it and encode a JPEG. Requests go one line at a time over stdin/stdout.
 * MSFS must be in windowed or borderless full screen (exclusive full screen can come out black).
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { Logger } from "./log.js";

const PROCESSES = (process.env.GLIDEPATH_SCREEN_PROCESS ?? "FlightSimulator2024,FlightSimulator").split(",").map((s) => s.trim()).filter(Boolean);

// Reads "<maxWidth> <quality>" per line; answers "OK <base64 jpeg>" or "ERR <reason>".
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class GpWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][GpWin]::SetProcessDPIAware()
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$names = @(${PROCESSES.map((p) => `'${p.replace(/'/g, "")}'`).join(",")})
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  try {
    $parts = $line.Split(' '); $maxW = [int]$parts[0]; $q = [long]$parts[1]
    $p = Get-Process -Name $names -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if (-not $p) { [Console]::Out.WriteLine('ERR nosim'); continue }
    $h = $p.MainWindowHandle
    if ([GpWin]::IsIconic($h)) { [Console]::Out.WriteLine('ERR minimized'); continue }
    $r = New-Object GpWin+RECT
    [void][GpWin]::GetWindowRect($h, [ref]$r)
    $w = $r.R - $r.L; $hh = $r.B - $r.T
    if ($w -lt 50 -or $hh -lt 50) { [Console]::Out.WriteLine('ERR minimized'); continue }
    $full = New-Object System.Drawing.Bitmap $w, $hh
    $g = [System.Drawing.Graphics]::FromImage($full)
    $g.CopyFromScreen($r.L, $r.T, 0, 0, (New-Object System.Drawing.Size $w, $hh))
    $g.Dispose()
    $tw = [Math]::Min($maxW, $w); $th = [int]($hh * $tw / $w)
    $small = New-Object System.Drawing.Bitmap $tw, $th
    $g2 = [System.Drawing.Graphics]::FromImage($small)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
    $g2.DrawImage($full, 0, 0, $tw, $th)
    $g2.Dispose(); $full.Dispose()
    $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $q
    $ms = New-Object System.IO.MemoryStream
    $small.Save($ms, $jpeg, $ep); $small.Dispose()
    [Console]::Out.WriteLine('OK ' + [Convert]::ToBase64String($ms.ToArray()))
    $ms.Dispose()
  } catch { [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '[\\r\\n]', ' ')) }
}
`;

const REASONS: Record<string, string> = {
  nosim: "Microsoft Flight Simulator isn't open on your PC.",
  minimized: "Microsoft Flight Simulator is minimized on your PC. Bring it back to see the live screen.",
};

export interface Shot { jpeg?: Buffer; error?: string }

export class ScreenCapture {
  private ps: ChildProcessWithoutNullStreams | null = null;
  private out = "";
  private waiter: ((line: string) => void) | null = null;
  private inflight: Promise<Shot> | null = null;
  private last: { at: number; key: string; shot: Shot } | null = null;
  private idle: NodeJS.Timeout | null = null;
  constructor(private readonly log: Logger) {}

  get supported(): boolean { return process.platform === "win32"; }

  /** One picture of the sim window, at most `width` pixels wide. Shared between viewers asking at the same moment. */
  grab(width: number, quality: number): Promise<Shot> {
    if (!this.supported) return Promise.resolve({ error: "The live screen works with the Bridge on Windows." });
    const key = `${width} ${quality}`;
    if (this.last && this.last.key === key && Date.now() - this.last.at < 120) return Promise.resolve(this.last.shot);
    if (this.inflight) return this.inflight;
    this.keepAlive();
    this.inflight = this.ask(key).then((line) => {
      const shot: Shot = line.startsWith("OK ") ? { jpeg: Buffer.from(line.slice(3), "base64") } : { error: REASONS[line.slice(4)] ?? `Couldn't capture the sim window (${line.slice(4, 120)}).` };
      this.last = { at: Date.now(), key, shot };
      return shot;
    }, (e: Error) => ({ error: e.message })).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private ask(line: string): Promise<string> {
    const fresh = !this.ps || this.ps.exitCode !== null;
    const ps = this.start();
    return new Promise((resolve, reject) => {
      // The first picture waits for PowerShell to start (several seconds on a cold PC).
      const t = setTimeout(() => { this.waiter = null; reject(new Error("The PC took too long to capture the screen.")); this.stop(); }, fresh ? 30_000 : 6000);
      this.waiter = (l) => { clearTimeout(t); resolve(l); };
      ps.stdin.write(`${line}\n`);
    });
  }

  private start(): ChildProcessWithoutNullStreams {
    if (this.ps && this.ps.exitCode === null) return this.ps;
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
    const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true });
    this.ps = ps; this.out = "";
    ps.stdout.setEncoding("utf8");
    ps.stdout.on("data", (d: string) => {
      this.out += d;
      let i: number;
      while ((i = this.out.indexOf("\n")) >= 0) {
        const line = this.out.slice(0, i).replace(/\r$/, ""); this.out = this.out.slice(i + 1);
        const w = this.waiter; this.waiter = null; w?.(line);
      }
    });
    ps.stderr.on("data", (d) => { const t = String(d); if (!/CLIXML|<Objs|<\/Objs>/.test(t)) this.log.warn(`Live screen: ${t.slice(0, 200)}`); });
    ps.on("exit", () => { if (this.ps === ps) this.ps = null; const w = this.waiter; this.waiter = null; w?.("ERR The capture helper stopped."); });
    this.log.info("Live screen: started (only while someone is watching)");
    return ps;
  }

  private keepAlive(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), 20_000);
  }

  stop(): void {
    if (this.idle) { clearTimeout(this.idle); this.idle = null; }
    if (this.ps) { this.log.info("Live screen: stopped (nobody watching)"); try { this.ps.stdin.end(); this.ps.kill(); } catch { /* gone */ } this.ps = null; }
  }
}
