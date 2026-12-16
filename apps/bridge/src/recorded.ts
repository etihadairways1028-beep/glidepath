/**
 * The copilot's recorded voice on the PC: the same recordings as the Glidepath app (built into the
 * Bridge with the app), decoded here and played through the headset filter. No internet needed.
 */
import { MPEGDecoder } from "mpg123-decoder";
import { appAsset } from "./assets.js";
import { AIRCRAFT_VOICE, VOICES, clipId, pilotWords } from "../../web/src/data/voicePack";

export const RECORDED_VOICES = VOICES.map((v) => ({ id: v.id, name: `${v.name} (${v.accent})` }));
export { AIRCRAFT_VOICE };

let manifest: Record<string, Set<string>> | null | undefined;
function have(voice: string): Set<string> | null {
  if (manifest === undefined) {
    try {
      const raw = appAsset("voice/manifest.json");
      const m = raw ? JSON.parse(raw.toString("utf8")) as { voices?: Record<string, string[]> } : null;
      manifest = m?.voices ? Object.fromEntries(Object.entries(m.voices).map(([k, v]) => [k, new Set(v)])) : null;
    } catch { manifest = null; }
  }
  return manifest?.[voice] ?? null;
}

/** Recordings that say this text, in order; null when some part has none. */
export function clipsFor(text: string, voice: string): string[] | null {
  const set = have(voice); if (!set) return null;
  const out: string[] = [];
  if (set.has(clipId(text))) return [clipId(text)];
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean)) {
    const whole = clipId(sentence);
    if (set.has(whole)) { out.push(whole); continue; }
    const words = pilotWords(sentence).split(" ").filter(Boolean);
    let i = 0, pieces = 0;
    while (i < words.length) {
      let hit: string | null = null, len = 0;
      for (let n = Math.min(8, words.length - i); n > 0 && !hit; n--) { const id = clipId(words.slice(i, i + n).join(" ")); if (set.has(id)) { hit = id; len = n; } }
      if (!hit) return null;
      out.push(hit); i += len; pieces++;
    }
    if (pieces > 12) return null;
  }
  return out.length ? out : null;
}

let decoder: MPEGDecoder | null = null;
const cache = new Map<string, Int16Array>();
/** The line as 16-bit samples at 24 kHz, or null if there's no recording for it. */
export async function recordedSamples(text: string, voice: string): Promise<{ rate: number; samples: Int16Array } | null> {
  const ids = clipsFor(text, voice);
  if (!ids) return null;
  if (!decoder) { decoder = new MPEGDecoder(); await decoder.ready; }
  const parts: Int16Array[] = [];
  let rate = 24000;
  for (const id of ids) {
    const key = `${voice}/${id}`;
    let s = cache.get(key);
    if (!s) {
      const mp3 = appAsset(`voice/${voice}/${id}.mp3`);
      if (!mp3) return null;
      await decoder.reset();
      const d = decoder.decode(new Uint8Array(mp3));
      rate = d.sampleRate || rate;
      const ch = d.channelData[0] ?? new Float32Array(0);
      s = new Int16Array(ch.length);
      for (let k = 0; k < ch.length; k++) s[k] = Math.max(-32767, Math.min(32767, Math.round(ch[k]! * 32767)));
      if (cache.size > 300) cache.clear();
      cache.set(key, s);
    }
    parts.push(s, new Int16Array(Math.round(rate * 0.025)));
  }
  const total = parts.reduce((n, p) => n + p.length, 0), out = new Int16Array(total);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return { rate, samples: out };
}
