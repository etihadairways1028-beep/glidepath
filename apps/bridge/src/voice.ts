/**
 * The copilot's voice in the cockpit: push-to-talk, a spoken first officer and his standard callouts.
 *
 * Everything runs on this PC with what Windows already has (free, no extra installs):
 *  - the microphone is recorded through Windows' own audio (winmm),
 *  - the copilot speaks with the Windows voices (System.Speech), through a headset-style filter,
 *  - with no Glidepath account, speech is recognised offline by Windows; signed in, it goes to the
 *    account's free Glidepath voice allowance (much better at aviation words).
 * Two small PowerShell helpers do the audio: one listens, one speaks, so talking never waits for speech.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { TelemetryFrame } from "@glidepath/protocol";
import type { Logger } from "./log.js";
import { RECORDED_VOICES, recordedSamples } from "./recorded.js";

export type PttMode = "hold" | "toggle";
export interface VoiceSettings {
  /** The copilot answers out loud. */
  speak: boolean;
  /** He makes the standard callouts (eighty knots, positive rate, one thousand…). */
  callouts: boolean;
  /** Headset sound: a narrow radio-style band with a soft hiss. Off = plain Windows voice. */
  headset: boolean;
  /** "rec:<id>" for a recorded first officer (the same voices as the app), a Windows voice name, or "" for Oliver, the recorded British first officer. */
  voiceName: string;
  /** SimConnect input definition, e.g. "joystick:0:button:3" or "shift+ctrl+t". "" = none bound. */
  ptt: string;
  /** hold: talk while held. toggle: press to talk, press again to send. */
  mode: PttMode;
}
export const DEFAULT_VOICE: VoiceSettings = { speak: true, callouts: true, headset: true, voiceName: "", ptt: "", mode: "hold" };

/** A key or joystick button SimConnect understands. Keys need a modifier so they don't fight the sim's own bindings. */
export function validPtt(def: string): boolean {
  return def === "" || /^joystick:[0-9]{1,2}:button:[0-9]{1,3}$/.test(def) || /^(shift\+)?(ctrl\+)?(alt\+)?[a-z0-9]$/.test(def) && /\+/.test(def);
}
/** "joystick:0:button:3" → "Joystick 1, button 4" (people count from one). */
export function pttLabel(def: string): string {
  const j = /^joystick:(\d+):button:(\d+)$/.exec(def);
  if (j) return `Joystick ${Number(j[1]) + 1}, button ${Number(j[2]) + 1}`;
  if (!def) return "Not set";
  return def.split("+").map((k) => k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1)).join(" + ");
}

/* ---------------- Callouts ---------------- */

/** The human first officer's callouts, from the live frames. One callout at a time; null when nothing is due. */
export class Callouts {
  private wasOnGround: boolean | null = null;
  private liftoffAt = 0;
  private landed = false;
  private said = new Set<string>();
  private last: { ias: number; agl: number; msl: number } | null = null;

  update(f: Pick<TelemetryFrame, "position" | "speed" | "controls">, now = Date.now()): string | null {
    const ground = f.position.onGround === true;
    const ias = f.speed.iasKt ?? 0, gs = f.speed.gsKt ?? 0, vs = f.speed.vsFpm ?? 0;
    const agl = f.position.altAglFt ?? 0, msl = f.position.altMslFt ?? 0;
    const prev = this.last; this.last = { ias, agl, msl };
    const was = this.wasOnGround; this.wasOnGround = ground;
    if (!prev || was === null) return null;
    let out: string | null = null;
    const once = (key: string, text: string) => { if (!out && !this.said.has(key)) { this.said.add(key); out = text; } };

    if (ground) {
      if (was === false) { this.landed = true; this.said.delete("1000"); this.said.delete("500"); }
      if (gs < 5) { this.landed = false; this.said.clear(); return null; }
      if (!this.landed && prev.ias < 80 && ias >= 80) once("80", "Eighty knots.");
      if (this.landed && prev.ias >= 70 && ias < 70) once("70", "Seventy knots.");
      return out;
    }
    if (was === true) this.liftoffAt = now;
    if (now - this.liftoffAt < 90_000 && agl >= 20 && vs >= 300) once("pr", "Positive rate.");
    if (prev.msl < 10_000 && msl >= 10_000 && vs > 0) once("10k-up", "Passing ten thousand.");
    if (prev.msl >= 10_000 && msl < 10_000 && vs < 0) once("10k-down", "Ten thousand.");
    if (agl > 2500) { this.said.delete("1000"); this.said.delete("500"); this.said.delete("10k-down"); this.said.delete("10k-up"); }
    if (vs < -150 && f.controls.gearDown === true) {
      if (prev.agl > 1000 && agl <= 1000) once("1000", "One thousand. Stable.");
      if (prev.agl > 500 && agl <= 500) once("500", "Five hundred.");
    }
    return out;
  }
}

/* ---------------- Audio files ---------------- */

/** The samples of a 16-bit mono PCM WAV (what both Windows recording and Windows voices give us here). */
export function readWav(buf: Buffer): { rate: number; samples: Int16Array } | null {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let rate = 0, bits = 0, chans = 0, i = 12;
  while (i + 8 <= buf.length) {
    const id = buf.toString("ascii", i, i + 4), size = buf.readUInt32LE(i + 4);
    if (id === "fmt ") { chans = buf.readUInt16LE(i + 10); rate = buf.readUInt32LE(i + 12); bits = buf.readUInt16LE(i + 22); }
    if (id === "data") {
      if (bits !== 16 || chans !== 1) return null;
      const n = Math.floor(Math.min(size, buf.length - i - 8) / 2), s = new Int16Array(n);
      for (let k = 0; k < n; k++) s[k] = buf.readInt16LE(i + 8 + k * 2);
      return { rate, samples: s };
    }
    i += 8 + size + (size & 1);
  }
  return null;
}
export function writeWav(rate: number, s: Int16Array): Buffer {
  const b = Buffer.alloc(44 + s.length * 2);
  b.write("RIFF", 0, "ascii"); b.writeUInt32LE(36 + s.length * 2, 4); b.write("WAVE", 8, "ascii");
  b.write("fmt ", 12, "ascii"); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii"); b.writeUInt32LE(s.length * 2, 40);
  for (let k = 0; k < s.length; k++) b.writeInt16LE(s[k]!, 44 + k * 2);
  return b;
}
/** Seconds of audio in a WAV we made. */
export const wavSeconds = (b: Buffer) => { const w = readWav(b); return w ? w.samples.length / w.rate : 0; };

/** Headset sound: band-limited to about 300–3,000 Hz, gently driven, with a quiet hiss and a key click at each end. */
export function headset(rate: number, src: Int16Array, seed = 7): Int16Array {
  let r = seed; const noise = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x3fffffff - 1; };
  const pad = Math.round(rate * 0.09), out = new Int16Array(src.length + pad * 2);
  const hp = Math.exp(-2 * Math.PI * 300 / rate), lp = 1 - Math.exp(-2 * Math.PI * 3000 / rate);
  let hpIn = 0, hpOut = 0, lp1 = 0, lp2 = 0;
  for (let k = 0; k < out.length; k++) {
    const x = k >= pad && k < pad + src.length ? src[k - pad]! / 32768 : 0;
    hpOut = hp * (hpOut + x - hpIn); hpIn = x;
    lp1 += lp * (hpOut - lp1); lp2 += lp * (lp1 - lp2);
    let y = Math.tanh(lp2 * 2.2) * 0.8 + noise() * 0.012;
    // The click of the interphone key as it opens and closes.
    const edge = Math.min(k, out.length - 1 - k);
    if (edge < rate * 0.012) y += noise() * 0.25 * (1 - edge / (rate * 0.012));
    out[k] = Math.max(-32767, Math.min(32767, Math.round(y * 32767)));
  }
  return out;
}
/** The short click you hear when you key the mic. */
export function keyClick(rate = 22050, up = false): Buffer {
  const n = Math.round(rate * 0.05), s = new Int16Array(n); let r = up ? 3 : 11;
  for (let k = 0; k < n; k++) { r = (r * 1103515245 + 12345) & 0x7fffffff; const env = Math.exp(-k / (rate * 0.008)); s[k] = Math.round(((r / 0x3fffffff - 1) * 0.35 + Math.sin(k * (up ? 0.25 : 0.32)) * 0.2) * env * 32767); }
  return writeWav(rate, s);
}

/* ---------------- The two PowerShell helpers ---------------- */

const LISTEN = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class GpMci {
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern int mciSendString(string c, StringBuilder r, int l, IntPtr h);
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern bool mciGetErrorString(int e, StringBuilder t, int l);
  public static string Do(string c) { int e = mciSendString(c, null, 0, IntPtr.Zero); if (e == 0) return ""; var t = new StringBuilder(256); mciGetErrorString(e, t, 256); return t.ToString(); }
}
"@
Add-Type -AssemblyName System.Speech
$commands = @()
foreach ($w in 'up','one','two','three','four','five','ten','fifteen','twenty','twenty five','thirty','forty','full') { $commands += "flaps $w" }
foreach ($w in 'landing lights','taxi lights','taxi light','strobes','strobe lights','beacon','nav lights','logo lights','wing lights','autopilot','seat belt signs','seatbelt sign','APU') { $commands += "$w on"; $commands += "$w off" }
$commands += 'gear up','gear down','parking brake set','set parking brake','release parking brake','parking brake off','parking brake on','autopilot engage','autopilot disconnect','before takeoff checklist','before start checklist','after takeoff checklist','approach checklist','landing checklist','after landing checklist','how long to go','when do we start down','check the fuel','say again','checked'
function B64($s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$s)) }
function Txt($b) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) }
[Console]::Out.WriteLine('READY')
while ($true) {
  $line = [Console]::In.ReadLine(); if ($line -eq $null) { break }
  $p = $line.Split(' ')
  try {
    switch ($p[0]) {
      'start' {
        [void][GpMci]::Do('close gprec')
        $e = [GpMci]::Do('open new type waveaudio alias gprec')
        if ($e) { [Console]::Out.WriteLine('ERR ' + (B64 ('MIC ' + $e))); continue }
        # 16 kHz 16-bit mono where the sound card takes it; otherwise whatever it records by default.
        if ([GpMci]::Do('set gprec bitspersample 16 samplespersec 16000 channels 1 bytespersec 32000 alignment 2')) { [void][GpMci]::Do('set gprec bitspersample 16 channels 1') }
        $e = [GpMci]::Do('record gprec')
        if ($e) { [void][GpMci]::Do('close gprec'); [Console]::Out.WriteLine('ERR ' + (B64 ('MIC ' + $e))) } else { [Console]::Out.WriteLine('OK') }
      }
      'stop' {
        $path = Txt $p[1]
        [void][GpMci]::Do('stop gprec')
        $e = [GpMci]::Do('save gprec "' + $path + '"')
        [void][GpMci]::Do('close gprec')
        if ($e) { [Console]::Out.WriteLine('ERR ' + (B64 $e)) } else { [Console]::Out.WriteLine('OK') }
      }
      'cancel' { [void][GpMci]::Do('close gprec'); [Console]::Out.WriteLine('OK') }
      'recognize' {
        $path = Txt $p[1]
        $rec = $null
        try { $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine (New-Object System.Globalization.CultureInfo 'en-US') } catch { $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine }
        # The things a captain says to his first officer, so Windows hears "gear up" and not "dear up";
        # free dictation for everything else (questions).
        $cmd = New-Object System.Speech.Recognition.Choices
        foreach ($c in $commands) { $cmd.Add($c) }
        $g = New-Object System.Speech.Recognition.Grammar (New-Object System.Speech.Recognition.GrammarBuilder $cmd)
        $g.Priority = 10; $g.Weight = 1.0; $g.Name = 'cockpit'
        $rec.LoadGrammar($g)
        $d = New-Object System.Speech.Recognition.DictationGrammar; $d.Weight = 0.4
        $rec.LoadGrammar($d)
        $rec.SetInputToWaveFile($path)
        $r = $rec.Recognize()
        $rec.Dispose()
        if ($r) { [Console]::Out.WriteLine('OK ' + (B64 $r.Text)) } else { [Console]::Out.WriteLine('OK ') }
      }
      default { [Console]::Out.WriteLine('ERR ' + (B64 'unknown')) }
    }
  } catch { [Console]::Out.WriteLine('ERR ' + (B64 $_.Exception.Message)) }
}
`;

const SPEAK = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$syn = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 22050, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono)
$player = $null
function B64($s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$s)) }
function Txt($b) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) }
[Console]::Out.WriteLine('READY')
while ($true) {
  $line = [Console]::In.ReadLine(); if ($line -eq $null) { break }
  $p = $line.Split(' ')
  try {
    switch ($p[0]) {
      'voices' {
        $v = $syn.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '~' + $_.VoiceInfo.Gender + '~' + $_.VoiceInfo.Culture.Name }
        [Console]::Out.WriteLine('OK ' + (B64 ($v -join '|')))
      }
      'synth' {
        $voice = Txt $p[1]; $path = Txt $p[2]; $text = Txt $p[3]
        if ($voice) { $syn.SelectVoice($voice) }
        $syn.Rate = 1
        $syn.SetOutputToWaveFile($path, $fmt)
        $syn.Speak($text)
        $syn.SetOutputToNull()
        [Console]::Out.WriteLine('OK')
      }
      'play' {
        if ($player) { $player.Stop() }
        $player = New-Object System.Media.SoundPlayer (Txt $p[1])
        $player.Load(); $player.Play()
        [Console]::Out.WriteLine('OK')
      }
      'hush' { if ($player) { $player.Stop() }; [Console]::Out.WriteLine('OK') }
      default { [Console]::Out.WriteLine('ERR ' + (B64 'unknown')) }
    }
  } catch { [Console]::Out.WriteLine('ERR ' + (B64 $_.Exception.Message)) }
}
`;

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s: string) => Buffer.from(s, "base64").toString("utf8");

/** One long-running PowerShell, asked one line at a time. */
class Helper {
  private ps: ChildProcessWithoutNullStreams | null = null;
  private out = "";
  private queue: Array<{ line: string; ms: number; resolve: (s: string) => void; reject: (e: Error) => void }> = [];
  private busy = false;
  private ready: Promise<void> | null = null;
  constructor(private readonly name: string, private readonly script: string, private readonly log: Logger) {}

  ask(line: string, ms = 15_000): Promise<string> {
    return new Promise((resolve, reject) => { this.queue.push({ line, ms, resolve, reject }); void this.pump(); });
  }
  warm(): void { void this.start().catch(() => { /* reported on use */ }); }
  stop(): void { try { this.ps?.stdin.end(); this.ps?.kill(); } catch { /* gone */ } this.ps = null; this.ready = null; }

  private start(): Promise<void> {
    if (this.ps && this.ps.exitCode === null && this.ready) return this.ready;
    const encoded = Buffer.from(this.script, "utf16le").toString("base64");
    const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true });
    this.ps = ps; this.out = "";
    ps.stdout.setEncoding("utf8");
    ps.stderr.on("data", (d) => { const t = String(d); if (!/CLIXML|<Objs|<\/Objs>/.test(t)) this.log.warn(`Copilot voice (${this.name}): ${t.slice(0, 200)}`); });
    this.ready = new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Windows took too long to start the copilot's voice.")), 30_000);
      const onLine = (l: string) => { if (l === "READY") { clearTimeout(t); resolve(); } else this.lineOut(l); };
      ps.stdout.on("data", (d: string) => {
        this.out += d; let i: number;
        while ((i = this.out.indexOf("\n")) >= 0) { const l = this.out.slice(0, i).replace(/\r$/, ""); this.out = this.out.slice(i + 1); onLine(l); }
      });
      ps.on("exit", () => { clearTimeout(t); if (this.ps === ps) { this.ps = null; this.ready = null; } reject(new Error("The copilot's voice helper stopped.")); this.lineOut("ERR " + b64("The copilot's voice helper stopped.")); });
    });
    return this.ready;
  }
  private waiter: ((l: string) => void) | null = null;
  private lineOut(l: string): void { const w = this.waiter; this.waiter = null; w?.(l); }

  private async pump(): Promise<void> {
    if (this.busy) return;
    const job = this.queue.shift(); if (!job) return;
    this.busy = true;
    try {
      await this.start();
      const line = await new Promise<string>((resolve, reject) => {
        const t = setTimeout(() => { this.waiter = null; reject(new Error("The copilot's voice took too long.")); this.stop(); }, job.ms);
        this.waiter = (l) => { clearTimeout(t); resolve(l); };
        this.ps!.stdin.write(job.line + "\n");
      });
      if (line.startsWith("OK")) job.resolve(line.slice(3)); else job.reject(new Error(unb64(line.slice(4)) || "Windows couldn't do that."));
    } catch (e) { job.reject(e as Error); }
    finally { this.busy = false; void this.pump(); }
  }
}

/* ---------------- The voice ---------------- */

export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

export class CopilotVoice {
  private readonly listen: Helper;
  private readonly speak: Helper;
  private readonly dir: string;
  private settingsFile: string;
  settings: VoiceSettings = { ...DEFAULT_VOICE };
  state: VoiceState = "idle";
  private recording = false;
  private recStarted = 0;
  private recTimer: NodeJS.Timeout | null = null;
  private sayChain: Promise<void> = Promise.resolve();
  private sayGen = 0;
  private voices: Array<{ name: string; gender: string; culture: string }> | null = null;
  /** Called with the recording when the captain lets go of push-to-talk. */
  onSpeech: ((wav: Buffer) => void) | null = null;
  /** Something to tell the panel (no microphone, etc.). */
  lastError: string | null = null;

  constructor(dataDir: string, private readonly log: Logger) {
    this.dir = join(dataDir, "voice"); try { mkdirSync(this.dir, { recursive: true }); } catch { /* read-only? then nothing is saved */ }
    this.settingsFile = join(dataDir, "copilot-voice.json");
    try { const j = JSON.parse(readFileSync(this.settingsFile, "utf8")) as Partial<VoiceSettings>; this.apply(j); } catch { /* defaults */ }
    this.listen = new Helper("listen", LISTEN, log);
    this.speak = new Helper("speak", SPEAK, log);
    try { writeFileSync(join(this.dir, "key-down.wav"), keyClick(22050, false)); writeFileSync(join(this.dir, "key-up.wav"), keyClick(22050, true)); } catch { /* no clicks */ }
  }

  get supported(): boolean { return process.platform === "win32"; }
  /** Start Windows' audio helpers ahead of the first press, so the first words aren't lost. */
  warm(): void { if (this.supported) { this.listen.warm(); this.speak.warm(); } }
  close(): void { this.listen.stop(); this.speak.stop(); }

  /** Returns an error message, or null when saved. */
  apply(p: Partial<VoiceSettings>): string | null {
    const s = { ...this.settings };
    for (const k of ["speak", "callouts", "headset"] as const) if (typeof p[k] === "boolean") s[k] = p[k];
    if (typeof p.voiceName === "string") { if (p.voiceName.length > 80 || (p.voiceName.startsWith("rec:") && !RECORDED_VOICES.some((v) => `rec:${v.id}` === p.voiceName))) return "That isn't a voice Glidepath knows."; s.voiceName = p.voiceName; }
    if (p.mode === "hold" || p.mode === "toggle") s.mode = p.mode;
    if (typeof p.ptt === "string") { const d = p.ptt.trim().toLowerCase(); if (!validPtt(d)) return "Pick a joystick button, or a key with Ctrl, Shift or Alt."; s.ptt = d; }
    this.settings = s;
    try { writeFileSync(this.settingsFile, JSON.stringify(s)); } catch { /* keep in memory */ }
    return null;
  }

  async listVoices(): Promise<Array<{ name: string; gender: string; culture: string }>> {
    if (!this.supported) return [];
    if (this.voices) return this.voices;
    const raw = unb64(await this.speak.ask("voices"));
    this.voices = raw ? raw.split("|").map((v) => { const [name = "", gender = "", culture = ""] = v.split("~"); return { name, gender, culture }; }) : [];
    return this.voices;
  }
  /** The recorded voice in use, or null for a Windows voice. */
  recordedVoice(): string | null {
    const v = this.settings.voiceName;
    if (!v) return RECORDED_VOICES[0]!.id;
    return v.startsWith("rec:") ? v.slice(4) : null;
  }
  /** The voice to use: the chosen one, else an English male voice (a first officer), else whatever Windows has. */
  async voiceToUse(): Promise<string> {
    const list = await this.listVoices().catch(() => []);
    if (this.settings.voiceName && list.some((v) => v.name === this.settings.voiceName)) return this.settings.voiceName;
    return (list.find((v) => v.gender === "Male" && v.culture.startsWith("en")) ?? list.find((v) => v.culture.startsWith("en")) ?? list[0])?.name ?? "";
  }

  /* --- Push-to-talk --- */

  /** The PTT went down (or up). Hold mode: talk while held. Toggle mode, or a button that never reports letting go: a second press sends. */
  ptt(down: boolean): void {
    if (!this.supported) { this.lastError = "Push-to-talk works with the Bridge on Windows."; return; }
    if (down) {
      if (this.recording) { void this.finish(); return; }
      void this.begin();
    } else if (this.settings.mode === "hold" && this.recording && Date.now() - this.recStarted > 250) void this.finish();
  }

  private async begin(): Promise<void> {
    if (this.state === "thinking") return;
    this.hush();
    this.recording = true; this.recStarted = Date.now(); this.state = "listening"; this.lastError = null;
    void this.speak.ask(`play ${b64(join(this.dir, "key-down.wav"))}`).catch(() => {});
    try { await this.listen.ask("start", 30_000); }
    catch (e) {
      this.recording = false; this.state = "idle";
      const m = (e as Error).message;
      this.lastError = m.startsWith("MIC ") ? "Windows couldn't record from a microphone. Check one is plugged in, set as the default recording device, and allowed in Settings › Privacy › Microphone (\"Let desktop apps access your microphone\")." : m;
      this.log.warn(`Copilot PTT: ${m}`);
      return;
    }
    // Nobody holds the button for a minute: send what we have.
    if (this.recTimer) clearTimeout(this.recTimer);
    this.recTimer = setTimeout(() => { if (this.recording) void this.finish(); }, 20_000);
  }

  private async finish(): Promise<void> {
    if (!this.recording) return;
    this.recording = false; if (this.recTimer) { clearTimeout(this.recTimer); this.recTimer = null; }
    void this.speak.ask(`play ${b64(join(this.dir, "key-up.wav"))}`).catch(() => {});
    if (Date.now() - this.recStarted < 350) { await this.listen.ask("cancel").catch(() => {}); this.state = "idle"; return; }
    this.state = "thinking";
    const file = join(this.dir, "ptt.wav");
    try {
      await this.listen.ask(`stop ${b64(file)}`);
      const wav = readFileSync(file);
      this.onSpeech?.(wav);
    } catch (e) { this.state = "idle"; this.lastError = (e as Error).message; }
  }

  /** Windows' own offline recognition: used when this PC isn't signed in to Glidepath. */
  async recognizeOffline(wav: Buffer): Promise<string> {
    const file = join(this.dir, "offline.wav"); writeFileSync(file, wav);
    return unb64(await this.listen.ask(`recognize ${b64(file)}`, 30_000)).trim();
  }

  /* --- Speaking --- */

  /** Say something in the cockpit. Replies wait for each other; a new press of the PTT cuts him off. */
  say(text: string, done?: () => void): void {
    if (!this.supported || !this.settings.speak || !text.trim()) { done?.(); return; }
    const gen = this.sayGen;
    this.sayChain = this.sayChain.then(async () => {
      if (gen !== this.sayGen) return;
      const n = Date.now() % 100_000, raw = join(this.dir, `say-${n}.wav`);
      try {
        // The recorded first officer when he has the line; the Windows voice otherwise.
        const rec = this.recordedVoice();
        const pcm = rec ? await recordedSamples(text, rec).catch(() => null) : null;
        if (pcm) writeFileSync(raw, writeWav(pcm.rate, pcm.samples));
        else await this.speak.ask(`synth ${b64(await this.voiceToUse())} ${b64(raw)} ${b64(spoken(text))}`, 30_000);
        let buf: Buffer = readFileSync(raw);
        if (this.settings.headset) { const w = readWav(buf); if (w) { buf = writeWav(w.rate, headset(w.rate, w.samples)); writeFileSync(raw, buf); } }
        if (gen !== this.sayGen) return;
        if (this.state === "idle") this.state = "speaking";
        await this.speak.ask(`play ${b64(raw)}`);
        await new Promise((r) => setTimeout(r, Math.ceil(wavSeconds(buf) * 1000) + 150));
      } catch (e) { this.log.warn(`Copilot voice: ${(e as Error).message}`); }
      finally { if (this.state === "speaking") this.state = "idle"; }
    }).finally(() => done?.());
  }
  /** Stop talking (the captain keyed the mic). */
  hush(): void { this.sayGen++; if (this.state === "speaking") this.state = "idle"; if (this.supported) void this.speak.ask("hush").catch(() => {}); }
  /** Thinking finished (the answer is being spoken or there's nothing to say). */
  idle(): void { if (this.state === "thinking") this.state = "idle"; }
  exists(): boolean { return existsSync(this.dir); }
}

/** Text for the Windows voice: pilots' words, not chat. "FL350" → "flight level three five zero", "Flaps 2." stays. */
export function spoken(t: string): string {
  const digits = (s: string) => s.split("").map((d) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "niner"][Number(d)] ?? d).join(" ");
  return t
    .replace(/[*#_`]/g, "")
    .replace(/\bFL\s?(\d{2,3})\b/g, (_, n: string) => `flight level ${digits(n)}`)
    // Airport codes letter by letter ("E G L L"); the words pilots say as words stay.
    .replace(/\b([A-Z]{4})\b/g, (m) => /^(LNAV|VNAV|ATIS|RNAV|MCDU|PAPI|CTOT|STAR|GEAR|FULL|AUTO|IDLE|TOGA|FLEX)$/.test(m) ? m : m.split("").join(" "))
    .replace(/(\d+)\s?fpm\b/gi, "$1 feet per minute")
    .replace(/(\d+)\s?kt\b/gi, "$1 knots")
    .replace(/(\d+)\s?ft\b/gi, "$1 feet")
    .replace(/(\d+)\s?nm\b/gi, "$1 miles")
    .replace(/\s+/g, " ").trim();
}
