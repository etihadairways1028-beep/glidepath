// Puts the recorded frames on their still layers, one encoded file per scene, joins them,
// and lays the narration under it. Env: OUT, VIDEO_DIR. Writes OUT/glidepath-setup-4k.mp4.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, renameSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.env.OUT, FPS = Number(process.env.FPS ?? 30), LEAD = 0.35;
const MODE = process.env.MODE ?? "all"; // segments: encode this machine's scenes; final: join everyone's
const order = JSON.parse(readFileSync(join(process.env.VIDEO_DIR, "narration.json"), "utf8")).scenes.map((s) => s.id);
let scenes = JSON.parse(readFileSync(join(OUT, "scenes.json"), "utf8"));
if (MODE === "final") {
  scenes = [];
  for (const d of readdirSync(join(OUT, "parts"))) { const f = join(OUT, "parts", d, "scenes.json"); if (existsSync(f)) scenes.push(...JSON.parse(readFileSync(f, "utf8")).map((s) => ({ ...s, file: join(OUT, "parts", d, s.id + ".mp4") }))); }
  scenes.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
const L = (n) => join(OUT, "layers", n + ".png");
const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), "-video_track_timescale", "30000"];
const POS = { desk: [624, 88], web: [192, 256], ipad: [622, 178] };
const BG = { desk: "desk-bg", web: "web-bg", ipad: "ipad-bg" };
const FADE_IN = new Set(["intro", "ipadcard", "outro", "download"]);

let t = 0; const parts = [], voice = [];
mkdirSync(join(OUT, "seg"), { recursive: true });
for (const s of scenes) {
  const secs = s.frames / FPS, src = join(OUT, "frames", s.id, "%05d.jpg"), tmp = join(OUT, "seg", s.id + ".part.mp4"), dst = join(OUT, "seg", s.id + ".mp4");
  const fades = [FADE_IN.has(s.id) ? `fade=t=in:st=0:d=0.35` : null, s.id === "outro" ? `fade=t=out:st=${(secs - 0.6).toFixed(2)}:d=0.6` : null].filter(Boolean);
  if (MODE === "final") { parts.push(s.file); const wav = join(OUT, "vo", s.id + ".wav"); if (existsSync(wav)) voice.push({ wav, at: t + LEAD }); t += secs; continue; }
  if (s.layout === "full") {
    ff(["-framerate", String(FPS), "-i", src, ...(fades.length ? ["-vf", fades.join(",")] : []), ...ENC, tmp]);
  } else {
    const [x, y] = POS[s.layout];
    const inputs = ["-framerate", String(FPS), "-i", L(BG[s.layout]), "-framerate", String(FPS), "-i", src];
    let g = `[0]loop=loop=-1:size=1:start=0[bg];[bg][1]overlay=${x}:${y}:shortest=1`;
    if (s.layout === "ipad") { inputs.push("-framerate", String(FPS), "-i", L("ipad-fg")); g += `[v0];[2]loop=loop=-1:size=1:start=0[fg];[v0][fg]overlay=0:0:shortest=1`; }
    g += (fades.length ? "," + fades.join(",") : "") + ",format=yuv420p[v]";
    ff([...inputs, "-filter_complex", g, "-map", "[v]", "-frames:v", String(s.frames), ...ENC, tmp]);
  }
  renameSync(tmp, dst);
  parts.push(dst);
  const wav = join(OUT, "vo", s.id + ".wav");
  if (existsSync(wav)) voice.push({ wav, at: t + LEAD });
  t += secs;
}
if (MODE === "segments") { writeFileSync(join(OUT, "seg", "scenes.json"), JSON.stringify(scenes)); console.log("Segments done"); process.exit(0); }
writeFileSync(join(OUT, "seg", "list.txt"), parts.map((p) => `file '${p}'`).join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", join(OUT, "seg", "list.txt"), "-c", "copy", join(OUT, "video-only.mp4")]);
// Narration: each line placed at its scene's start.
const ins = voice.flatMap((v) => ["-i", v.wav]);
const mix = voice.map((v, i) => `[${i}]adelay=${Math.round(v.at * 1000)}:all=1[a${i}]`).join(";") + ";" + voice.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${voice.length}:normalize=0,apad,atrim=duration=${t.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11[a]`;
ff([...ins, "-filter_complex", mix, "-map", "[a]", "-ar", "48000", join(OUT, "voice.wav")]);
ff(["-i", join(OUT, "video-only.mp4"), "-i", join(OUT, "voice.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", join(OUT, "glidepath-setup-4k.mp4")]);
console.log(`Done: ${t.toFixed(1)} s`);
