/**
 * What the Bridge setup shows on its Network step, all read from this PC:
 *  - the networks this PC is on (Wi-Fi name where Windows gives it, and each address),
 *  - how many other devices this PC can see on them (the ARP table: devices it has talked to),
 *  - whether Windows Firewall lets those devices reach the Bridge.
 * Opening the firewall needs one Windows permission prompt (UAC). Nothing here sends anything anywhere.
 */
import { execFile } from "node:child_process";
import { networkInterfaces, platform } from "node:os";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export interface NetAdapter { name: string; address: string; kind: "wifi" | "ethernet" | "other" }
export interface NetInfo {
  adapters: NetAdapter[];
  /** Wi-Fi network name, when this PC is on Wi-Fi and Windows says which. */
  ssid: string | null;
  /** Other devices this PC can see on its networks (null when it can't tell). */
  devices: number | null;
  /** open: devices on your network can reach the Bridge. closed: Windows Firewall blocks it. unknown: not Windows, or it couldn't check. */
  firewall: "open" | "closed" | "unknown";
}

const RULE = "Glidepath Bridge";
const win = platform() === "win32";

function run(cmd: string, args: string[], timeout = 6000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 1024 * 1024 }, (err, stdout) => resolve({ ok: !err, out: String(stdout ?? "") }));
    } catch { resolve({ ok: false, out: "" }); }
  });
}

export function adapters(): NetAdapter[] {
  const out: NetAdapter[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal || a.address.startsWith("169.254.")) continue;
      // Virtual adapters (WSL, Hyper-V, VPNs, VirtualBox) aren't networks an iPad can be on.
      if (/vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|Tailscale|ZeroTier|docker|br-|veth/i.test(name)) continue;
      out.push({ name, address: a.address, kind: /wi-?fi|wlan|wireless/i.test(name) ? "wifi" : /ethernet|^eth|^en/i.test(name) ? "ethernet" : "other" });
    }
  }
  return out;
}

async function ssid(): Promise<string | null> {
  if (!win) return null;
  const r = await run("netsh", ["wlan", "show", "interfaces"]);
  if (!r.ok) return null;
  const m = /^\s*SSID\s*:\s*(.+)$/m.exec(r.out);
  return m?.[1]?.trim() || null;
}

async function deviceCount(ads: NetAdapter[]): Promise<number | null> {
  if (!ads.length) return 0;
  const r = await run(win ? "arp" : "ip", win ? ["-a"] : ["neigh"]);
  if (!r.ok) return null;
  const prefixes = ads.map((a) => a.address.split(".").slice(0, 3).join(".") + ".");
  const seen = new Set<string>();
  for (const line of r.out.split(/\r?\n/)) {
    const ip = /(\d{1,3}(?:\.\d{1,3}){3})/.exec(line)?.[1];
    if (!ip || !prefixes.some((p) => ip.startsWith(p))) continue;
    if (/\.(255|0)$/.test(ip) || ads.some((a) => a.address === ip)) continue;
    // Windows: only "dynamic" entries are real devices; Linux: skip FAILED/INCOMPLETE.
    if (win ? !/dynamic|dynamisch|dynamique|dinámic|dinamic/i.test(line) : /FAILED|INCOMPLETE/.test(line)) continue;
    seen.add(ip);
  }
  // The router is in the table too; count it as a device you have, it's honest either way.
  return seen.size;
}

export async function firewallState(): Promise<NetInfo["firewall"]> {
  if (!win) return "unknown";
  // Open only if a rule lets THIS copy of the Bridge in (an older copy elsewhere doesn't count:
  // listening without a rule for this program makes Windows pop up a firewall warning).
  const r = await run("netsh", ["advfirewall", "firewall", "show", "rule", `name=${RULE}`, "verbose"]);
  if (!r.ok) return "closed";
  return r.out.toLowerCase().includes(process.execPath.toLowerCase()) ? "open" : "closed";
}

export async function netInfo(): Promise<NetInfo> {
  const ads = adapters();
  const [s, d, f] = await Promise.all([ssid(), deviceCount(ads), firewallState()]);
  return { adapters: ads, ssid: s, devices: d, firewall: f };
}

/**
 * Open Windows Firewall for the Bridge: Windows shows its own permission prompt.
 * Resolves when the prompt is answered (or after 2 minutes), with the new state.
 */
export async function openFirewall(dataDir: string, port: number): Promise<{ firewall: NetInfo["firewall"]; error: string | null }> {
  if (!win) return { firewall: "unknown", error: null };
  const exe = process.execPath;
  const script = join(dataDir, "open-network.cmd");
  const lines = [
    "@echo off",
    `netsh advfirewall firewall delete rule name="${RULE}" >nul 2>&1`,
    `netsh advfirewall firewall add rule name="${RULE}" dir=in action=allow program="${exe}" enable=yes profile=any >nul`,
    `netsh advfirewall firewall add rule name="${RULE}" dir=in action=allow protocol=TCP localport=${port} enable=yes profile=any >nul`,
    `netsh advfirewall firewall add rule name="${RULE}" dir=in action=allow protocol=TCP localport=${port + 1}-${port + 5} enable=yes profile=any >nul`,
    `netsh advfirewall firewall add rule name="${RULE}" dir=in action=allow protocol=UDP localport=5353 program="${exe}" enable=yes profile=any >nul`,
  ];
  try { writeFileSync(script, lines.join("\r\n") + "\r\n"); } catch { return { firewall: await firewallState(), error: "Couldn't prepare the network settings." }; }
  const ps = `try { Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','"${script.replace(/'/g, "''")}"' -Verb RunAs -Wait -WindowStyle Hidden; exit 0 } catch { exit 5 }`;
  const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps], 120_000);
  const fw = await firewallState();
  if (fw === "open") return { firewall: fw, error: null };
  return { firewall: fw, error: r.ok ? "Windows didn't open the network for Glidepath. Try again and choose Yes." : "Permission wasn't given. Choose Yes on the Windows prompt to let your iPad on the same Wi-Fi reach this PC." };
}

/* ---- Start with Windows (your user only, no admin) ---- */
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
export async function startsWithWindows(): Promise<boolean | null> {
  if (!win) return null;
  const r = await run("reg", ["query", RUN_KEY, "/v", "GlidepathBridge"]);
  return r.ok && /GlidepathBridge/.test(r.out);
}
export async function setStartWithWindows(on: boolean): Promise<boolean | null> {
  if (!win) return null;
  if (on) await run("reg", ["add", RUN_KEY, "/v", "GlidepathBridge", "/t", "REG_SZ", "/d", `"${process.execPath}" --background`, "/f"]);
  else await run("reg", ["delete", RUN_KEY, "/v", "GlidepathBridge", "/f"]);
  return startsWithWindows();
}
