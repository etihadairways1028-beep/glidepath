// The copilot's voice on real Windows: the Windows voices speak (with the headset sound), Windows hears it
// back offline, the account's voice allowance hears it through the PC key (as push-to-talk does), the AI
// answers in spoken style, and push-to-talk without a microphone says so plainly. Throwaway account.
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopilotVoice, readWav } from "../../apps/bridge/src/voice.ts";

const API = process.env.API || "https://glidepath-accounts.webeyepagesdev.workers.dev";
let failed = false, token: string | null = null;
const ok = (n: string, p: boolean, d = "") => { console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`); if (!p) failed = true; };
const log = { info: (m: string) => console.log("  log:", m), warn: (m: string) => console.log("  warn:", m), error: (m: string) => console.log("  error:", m), debug: () => {}, child() { return log; } };
const j = async (path: string, init: RequestInit = {}, t?: string | null, extra: Record<string, string> = {}) => { const r = await fetch(API + path, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra } }); return { s: r.status, b: await r.json().catch(() => ({})) as Record<string, any> }; };

const dir = mkdtempSync(join(tmpdir(), "gpv-"));
const v = new CopilotVoice(dir, log as never);
try {
  const voices = await v.listVoices();
  ok("Windows lists its voices", voices.length > 0, voices.map((x) => `${x.name} ${x.gender}`).join(", "));

  // Plain voice first (for recognition), then the headset version.
  v.apply({ headset: false });
  await new Promise<void>((r) => v.say("Gear up. Flaps two.", r));
  const plain = readdirSync(join(dir, "voice")).filter((f) => f.startsWith("say-")).map((f) => join(dir, "voice", f))[0];
  const wav = plain ? readFileSync(plain) : Buffer.alloc(0);
  const w = readWav(wav);
  ok("The copilot speaks (Windows voice to audio)", !!w && w.samples.length > w.rate * 0.6, w ? `${(w.samples.length / w.rate).toFixed(1)} s at ${w.rate} Hz` : "no audio");

  v.apply({ headset: true });
  await new Promise<void>((r) => v.say("Positive rate.", r));
  ok("The headset version plays too", readdirSync(join(dir, "voice")).filter((f) => f.startsWith("say-")).length >= 1);

  try { const heard = await v.recognizeOffline(wav); ok("Windows hears it back offline (no account)", /gear/i.test(heard), JSON.stringify(heard)); }
  catch (e) { ok("Windows hears it back offline (no account)", false, (e as Error).message); }

  v.ptt(true);
  for (let i = 0; i < 60 && v.state === "listening" && !v.lastError; i++) await new Promise((r) => setTimeout(r, 500));
  console.log("  push-to-talk on this machine:", v.state, v.lastError ?? "(recording)");
  v.ptt(false);
  ok("Push-to-talk either records or explains the microphone in plain words", !v.lastError || /microphone/.test(v.lastError), v.lastError ?? "recorded");

  const su = await j("/auth/signup", { method: "POST", body: JSON.stringify({ email: `ci-voice-${Date.now()}@example.com`, password: "test-password-123", name: "CI" }) });
  token = su.b.token; ok("Throwaway account", !!token);
  const key = (await j("/relay/link", { method: "POST", body: JSON.stringify({ bridge_id: "ci-voice", name: "CI PC" }) }, token)).b.key;
  ok("PC key", !!key);
  const t = await fetch(API + "/relay/transcribe", { method: "POST", headers: { "Content-Type": "audio/wav", "x-relay-key": key }, body: wav });
  const tj = await t.json().catch(() => ({})) as { text?: string; error?: string };
  ok("Glidepath hears push-to-talk through the PC key", t.status === 200 && /gear/i.test(tj.text ?? ""), JSON.stringify(tj).slice(0, 120));
  const viaSite = await fetch("https://glidepath-ad9.pages.dev/acct/relay/transcribe", { method: "POST", headers: { "Content-Type": "audio/wav", "x-relay-key": key }, body: wav });
  ok("…and through the website's forwarder", viaSite.status === 200, String(viaSite.status));
  ok("A wrong PC key can't use it", (await fetch(API + "/relay/transcribe", { method: "POST", headers: { "x-relay-key": "f".repeat(64) }, body: wav })).status === 401);
  const ai = await j("/relay/ai", { method: "POST", body: JSON.stringify({ spoken: true, messages: [{ role: "user", content: "What's our cruise level and how long to go?" }], facts: { phase: "CRUISE", altitudeFt: 35000, groundSpeedKt: 460, distanceToGoNm: 230, arrival: "EGCC" } }) }, null, { "x-relay-key": key });
  const words = String(ai.b.answer ?? "").split(/\s+/).length;
  ok("The AI answers like a first officer on the flight deck (short, spoken)", ai.s === 200 && words <= 45 && !/[*#]/.test(ai.b.answer ?? ""), `${words} words: ${String(ai.b.answer ?? ai.b.error).slice(0, 160)}`);
} catch (e) { ok("Check ran to the end", false, String(e)); }
finally { v.close(); if (token) await j("/me", { method: "DELETE" }, token); }
process.exit(failed ? 1 : 0);
