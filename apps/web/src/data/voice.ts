/**
 * Plays the copilot's recorded lines (data/voicePack) through Web Audio, with an interphone sound
 * like a real headset: band-limited, gently driven, a soft hiss and the click of the key.
 * The aircraft's own callouts (radio altitude, minimums) come through a cleaner cockpit speaker.
 * speak() answers false when it has no recording for the line, so the caller can use the device's voice.
 */
import { AIRCRAFT_VOICE, DEFAULT_VOICE, VOICES, clipId, pilotWords } from "./voicePack";
import { settingsStore } from "./store";

type Kind = "fo" | "aircraft";
const BASE = "voice/";
let ctx: AudioContext | null = null;
let manifest: Promise<{ rev: string; voices: Record<string, Set<string>> } | null> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let gen = 0;
let playing: AudioScheduledSourceNode[] = [];
let chain: Promise<unknown> = Promise.resolve();

export const voiceChoice = (): string => {
  const v = settingsStore.get().copilotVoice ?? DEFAULT_VOICE;
  return v === "device" || VOICES.some((x) => x.id === v) ? v : DEFAULT_VOICE;
};
export const usesRecordedVoice = () => voiceChoice() !== "device" && typeof window !== "undefined" && !!(window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC({ latencyHint: "interactive" });
  return ctx;
}
/** iPad and iPhone only allow sound after a tap: wake the audio on the first one. */
if (typeof window !== "undefined") {
  const wake = () => {
    const c = audio(); if (!c) return;
    void c.resume().then(() => { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(); });
    if (c.state === "running") { window.removeEventListener("pointerdown", wake, true); window.removeEventListener("keydown", wake, true); }
  };
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);
}

function loadManifest() {
  manifest ??= fetch(`${BASE}manifest.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((m: { rev?: string; voices?: Record<string, string[]> } | null) => m?.voices ? { rev: String(m.rev ?? "1"), voices: Object.fromEntries(Object.entries(m.voices).map(([k, v]) => [k, new Set(v)])) } : null)
    .catch(() => { manifest = null; return null; });
  return manifest;
}
function clip(voice: string, id: string, rev: string): Promise<AudioBuffer | null> {
  const key = `${voice}/${id}`;
  let p = buffers.get(key);
  if (!p) {
    const c = audio();
    p = !c ? Promise.resolve(null) : fetch(`${BASE}${voice}/${id}.mp3?r=${rev}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => new Promise<AudioBuffer>((res, rej) => { void c.decodeAudioData(b, res, rej)?.catch?.(rej); }))
      .catch(() => { buffers.delete(key); return null; });
    buffers.set(key, p);
  }
  return p;
}

/** Which recordings say this text, in order; null if any part has none. Longest phrases first. */
async function resolve(text: string, voice: string): Promise<string[] | null> {
  const m = await loadManifest();
  const have = m?.voices[voice];
  if (!have) return null;
  const out: string[] = [];
  if (have.has(clipId(text))) return [clipId(text)];
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean)) {
    const whole = clipId(sentence);
    if (have.has(whole)) { out.push(whole); continue; }
    // Build it from pieces: "Flight level 350 set." → "flight level" "three" "five" "zero" "set".
    const words = pilotWords(sentence).split(" ").filter(Boolean);
    let i = 0, pieces = 0;
    while (i < words.length) {
      let hit: string | null = null, len = 0;
      for (let n = Math.min(8, words.length - i); n > 0 && !hit; n--) { const id = clipId(words.slice(i, i + n).join(" ")); if (have.has(id)) { hit = id; len = n; } }
      if (!hit) return null;
      out.push(hit); i += len; pieces++;
    }
    if (pieces > 12) return null;
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------------ the sound */

let noiseBuf: AudioBuffer | null = null;
function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
  let x = 0; for (let i = 0; i < d.length; i++) { x = x * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = x; }
  return (noiseBuf = b);
}
function curve(k: number): Float32Array {
  const n = 1024, a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(k * x) / Math.tanh(k); }
  return a;
}
/** The path to the speakers: a headset for the copilot, the cockpit speaker for the aircraft. */
function output(c: AudioContext, kind: Kind, headset: boolean): AudioNode {
  const out = c.createGain();
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
  comp.connect(c.destination);
  if (kind === "aircraft") {
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 380;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4200;
    const pk = c.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = 2200; pk.gain.value = 3;
    out.gain.value = 0.95; out.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(comp);
    return out;
  }
  if (!headset) { out.gain.value = 1; out.connect(comp); return out; }
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300; hp.Q.value = 0.8;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400; lp.Q.value = 0.9;
  const pk = c.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = 1700; pk.gain.value = 5; pk.Q.value = 0.9;
  const drive = c.createWaveShaper(); drive.curve = curve(2.2) as Float32Array<ArrayBuffer>; drive.oversample = "2x";
  out.gain.value = 1.15; out.connect(hp); hp.connect(pk); pk.connect(drive); drive.connect(lp); lp.connect(comp);
  return out;
}

/** Plays the clips one after another; resolves when done (or stopped). */
async function play(voice: string, ids: string[], kind: Kind): Promise<void> {
  const c = audio(); const m = await loadManifest();
  if (!c || !m) return;
  if (c.state !== "running") await c.resume().catch(() => undefined);
  const my = gen;
  const bufs = await Promise.all(ids.map((id) => clip(voice, id, m.rev)));
  if (my !== gen || bufs.some((b) => !b)) return;
  const headset = kind === "fo" && settingsStore.get().interphone !== false;
  const dest = output(c, kind, headset);
  let t = c.currentTime + 0.06;
  const start = t;
  if (headset) { click(c, dest, t, false); t += 0.07; }
  for (const b of bufs) {
    const s = c.createBufferSource(); s.buffer = b; s.connect(dest); s.start(t); playing.push(s);
    t += b!.duration + 0.025;
  }
  if (headset) {
    // The open mic: a quiet hiss for as long as he's keyed, then the click as he lets go.
    const n = c.createBufferSource(); n.buffer = noise(c); n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2000; bp.Q.value = 0.5;
    const g = c.createGain(); g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(0.018, start + 0.03); g.gain.setValueAtTime(0.018, t); g.gain.linearRampToValueAtTime(0, t + 0.04);
    n.connect(bp); bp.connect(g); g.connect(c.destination); n.start(start); n.stop(t + 0.06); playing.push(n);
    click(c, dest, t + 0.02, true); t += 0.08;
  }
  await new Promise<void>((res) => { const wait = Math.max(0, (t - c.currentTime) * 1000) + 40; const timer = setTimeout(res, wait); stopWaiters.add(() => { clearTimeout(timer); res(); }); });
  playing = playing.filter((s) => { try { return (s as unknown as { playbackState?: number }).playbackState !== 3; } catch { return false; } });
}
const stopWaiters = new Set<() => void>();
function click(c: AudioContext, dest: AudioNode, at: number, up: boolean) {
  const n = Math.round(c.sampleRate * 0.03), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = ((Math.random() * 2 - 1) * 0.5 + Math.sin(i * (up ? 0.22 : 0.3)) * 0.35) * Math.exp(-i / (c.sampleRate * (up ? 0.004 : 0.006)));
  const s = c.createBufferSource(); s.buffer = b; const g = c.createGain(); g.gain.value = 0.55; s.connect(g); g.connect(dest); s.start(at); playing.push(s);
}

/**
 * Say a line in the copilot's recorded voice (or the aircraft's). Lines wait for each other.
 * Resolves true once spoken, false if there's no recording for it (use the device voice then).
 */
export function speak(text: string, kind: Kind = "fo"): Promise<boolean> {
  const voice = kind === "aircraft" ? AIRCRAFT_VOICE.id : voiceChoice();
  if (voice === "device" || !audio()) return Promise.resolve(false);
  const my = gen;
  const p = chain.then(async () => {
    if (my !== gen) return true;
    const ids = await resolve(text, voice);
    if (!ids) return false;
    await play(voice, ids, kind);
    return true;
  });
  chain = p.catch(() => undefined);
  return p.catch(() => false);
}
/** Can this line be said with recordings? */
export async function canSpeak(text: string, kind: Kind = "fo"): Promise<boolean> {
  const voice = kind === "aircraft" ? AIRCRAFT_VOICE.id : voiceChoice();
  return voice !== "device" && !!audio() && !!(await resolve(text, voice));
}
/** Stop talking now (the captain keyed the mic, or a new callout matters more). */
export function hushVoice() {
  gen++;
  for (const s of playing) { try { s.stop(); } catch { /* already stopped */ } }
  playing = [];
  for (const w of stopWaiters) w();
  stopWaiters.clear();
}
/** Fetch and decode the chosen voice's recordings in the background, so the first callout is instant. */
export async function warmVoice(voice = voiceChoice()) {
  if (voice === "device") return;
  const m = await loadManifest(); if (!m) return;
  const all = [...[...(m.voices[voice] ?? [])].map((id) => [voice, id]), ...[...(m.voices[AIRCRAFT_VOICE.id] ?? [])].map((id) => [AIRCRAFT_VOICE.id, id])];
  for (let i = 0; i < all.length; i += 6) {
    await Promise.all(all.slice(i, i + 6).map(([v, id]) => fetch(`${BASE}${v}/${id}.mp3?r=${m.rev}`).catch(() => null)));
    await new Promise((r) => setTimeout(r, 120));
  }
}
/** A sample line, for the voice picker. */
export async function previewVoice(voice: string): Promise<boolean> {
  const c = audio(); if (!c) return false;
  await c.resume().catch(() => undefined);
  hushVoice();
  const m = await loadManifest(); const have = m?.voices[voice];
  if (!m || !have) return false;
  const lines = ["Good morning, captain. Ready when you are.", "V1.", "Rotate.", "Positive rate. Gear up."];
  const ids = lines.map(clipId).filter((id) => have.has(id));
  if (!ids.length) return false;
  for (const id of ids) { await play(voice, [id], "fo"); await new Promise((r) => setTimeout(r, 250)); }
  return true;
}
