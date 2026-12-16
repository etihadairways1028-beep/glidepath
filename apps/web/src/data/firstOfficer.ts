/**
 * Talking First Officer: speech in and out, and understanding what the pilot said.
 * Speech uses the browser's own engines (Safari and Chrome both have them; no account needed).
 * The parsing is plain rules, so checklists and flight questions work without any AI.
 */
import { activeAccount, authedBytes } from "./cloud";
import type { QuickQuestion } from "@glidepath/flight-engine";
import type { List } from "./checklists";
import { hushVoice, speak as speakRecorded, usesRecordedVoice } from "./voice";

/* ------------------------------ understanding ------------------------------ */

export type Command =
  | { kind: "checklist"; id: string | null }
  | { kind: "question"; q: QuickQuestion }
  | { kind: "stop" }
  | { kind: "ai"; text: string }
  | { kind: "none" };

const norm = (t: string) => t.toLowerCase().replace(/[^\w\s']/g, " ").replace(/\s+/g, " ").trim();
/** The wake word, with the ways speech engines tend to hear it. */
const WAKE = /\b(glide ?path|glidepath|guide ?path|glide bath|fly path)\b/;
export const hasWake = (t: string) => WAKE.test(norm(t));
export const stripWake = (t: string) => norm(t).replace(WAKE, "").replace(/^(hey|ok|okay)\s+/, "").trim();

const QUESTIONS: Array<[RegExp, QuickQuestion]> = [
  [/\b(top of descent|t ?o ?d|start (down|descending|the descent)|when (do|should) (i|we) (descend|start down)|descent)\b/, "descent"],
  [/\b(on time|eta|arrive|arrival time|land at|when (do|will) (i|we) (land|arrive|get there))\b/, "arrival"],
  [/\b(fuel)\b/, "fuel"],
  [/\b(weather|metar|wind at|winds at|visibility|qnh)\b/, "weather"],
  [/\b(runway|which runway|landing runway)\b/, "runway"],
  [/\b(how was (my|the|that) landing|landing grade|rate my landing|how did i land|butter)\b/, "landing"],
  [/\b(how('s| is) the flight|how are we doing|status|where are we|distance to go|how far)\b/, "status"],
];

/** What the pilot asked for, outside a checklist. `lists` lets "before start checklist" find the right one. */
export function parseCommand(raw: string, lists: List[]): Command {
  const t = stripWake(raw);
  if (!t) return { kind: "none" };
  if (/^(stop|cancel|never mind|nevermind|quiet|be quiet|shut up)\b/.test(t)) return { kind: "stop" };
  if (/\bchecklist\b|\bcheck list\b/.test(t)) {
    const want = t.replace(/\b(check ?list|run|the|please|do|read|start|let's|lets|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
    if (!want) return { kind: "checklist", id: null };
    // best title match by shared words ("before take off" ~ "Before take-off")
    const words = want.replace(/take ?off/g, "takeoff").split(" ");
    let best: { id: string; score: number } | null = null;
    for (const l of lists) {
      const title = norm(l.title).replace(/take ?off/g, "takeoff").replace(/-/g, " ");
      const score = words.filter((w) => w.length > 1 && title.includes(w)).length;
      if (score > 0 && (!best || score > best.score)) best = { id: l.id, score };
    }
    return { kind: "checklist", id: best?.id ?? null };
  }
  for (const [re, q] of QUESTIONS) if (re.test(t)) return { kind: "question", q };
  return { kind: "ai", text: t };
}

export type Reply = "ok" | "skip" | "repeat" | "stop" | null | "do";
/** The pilot's answer to a checklist challenge. Any real answer counts ("set", "on", "checked", a value…). */
export function parseReply(raw: string): Reply {
  const t = stripWake(raw);
  if (!t) return null;
  if (/\b(stop|cancel|abort)\b/.test(t)) return "stop";
  if (/\b(say again|repeat|again|pardon|what)\b/.test(t)) return "repeat";
  if (/\b(skip|next|later|not yet|standby|stand by)\b/.test(t)) return "skip";
  if (/\b(you do it|do it for me|set it for me|you set it|your side|you can do it|go ahead and set it)\b/.test(t)) return "do";
  return "ok";
}

/* --------------------------------- voice ----------------------------------- */

let chosen: SpeechSynthesisVoice | null = null;
function voice(): SpeechSynthesisVoice | null {
  if (chosen || !("speechSynthesis" in window)) return chosen;
  const vs = window.speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
  const pref = [/premium|enhanced|natural/i, /^(Daniel|Arthur|Oliver|Serena|Samantha|Alex)\b/, /Google UK English Male|Google US English/];
  for (const re of pref) { const v = vs.find((x) => re.test(x.name)); if (v) { chosen = v; return v; } }
  return (chosen = vs[0] ?? null);
}
if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.addEventListener?.("voiceschanged", () => { chosen = null; });

/** Say something; resolves when it's finished (or after a safety timeout). */
export async function say(text: string): Promise<void> {
  // His recorded voice when there's a recording for the line; this device's voice otherwise.
  if (usesRecordedVoice() && await speakRecorded(text)) return;
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    const v = voice(); if (v) u.voice = v;
    u.lang = v?.lang ?? "en-GB"; u.rate = 1.04; u.pitch = 1;
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, 1500 + text.length * 90);
    u.onend = done; u.onerror = done;
    window.speechSynthesis.speak(u);
  });
}
export const hush = () => { hushVoice(); if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };

/* -------------------------------- listening -------------------------------- */

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
const RecCtor = (): (new () => Rec) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
/**
 * iPad and iPhone Home Screen apps often have no working speech recognition, and some browsers
 * have none at all. There, the app records what you say and Glidepath AI (Whisper on Cloudflare)
 * writes it down: it needs a signed-in Glidepath account.
 */
const canRecord = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined" && window.isSecureContext;
const standaloneIos = () => typeof navigator !== "undefined" && (navigator as unknown as { standalone?: boolean }).standalone === true;
const useRecorder = () => canRecord() && !!activeAccount() && (!RecCtor() || standaloneIos());
export const canListen = () => typeof window !== "undefined" && (!!RecCtor() || (canRecord() && !!activeAccount()));
/** Hands-free listening needs the browser's own recognizer (recording all the time would use the AI allowance). */
export const canHandsFree = () => typeof window !== "undefined" && !!RecCtor() && !standaloneIos();
export const voiceNeedsAccount = () => typeof window !== "undefined" && !RecCtor() && canRecord() && !activeAccount();

/** Record until you stop talking (or maxMs), then turn it into text with Glidepath AI. */
function recordOnce(onHeard?: (partial: string) => void, maxMs = 8000): { done: Promise<string>; cancel: () => void; finish: () => void } {
  let cancelled = false, manual = false, stopNow: () => void = () => undefined;
  const done = (async () => {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { throw new Error("Glidepath isn't allowed to use the microphone. Allow it in Settings for this app."); }
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    // Stop after about a second of quiet once you've started talking.
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ac = AC ? new AC() : null, an = ac?.createAnalyser();
    if (ac && an) { ac.createMediaStreamSource(stream).connect(an); an.fftSize = 1024; }
    const buf = new Uint8Array(an?.fftSize ?? 0);
    let spoke = !an, quietSince = 0;
    const t0 = Date.now();
    onHeard?.("Listening…");
    await new Promise<void>((res) => {
      const finish = () => { clearInterval(tick); if (rec.state !== "inactive") rec.stop(); };
      stopNow = finish;
      rec.onstop = () => res();
      rec.start(250);
      const tick = setInterval(() => {
        if (cancelled || Date.now() - t0 > maxMs) return finish();
        if (!an) return;
        an.getByteTimeDomainData(buf);
        let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        if (peak > 14) { spoke = true; quietSince = 0; } else if (spoke) { quietSince ||= Date.now(); if (Date.now() - quietSince > 1100) finish(); }
        else if (Date.now() - t0 > 5000) finish();
      }, 100);
    });
    stream.getTracks().forEach((t) => t.stop()); void ac?.close();
    if (cancelled || (!spoke && !manual)) return "";
    onHeard?.("Working it out…");
    const r = await authedBytes<{ text: string }>("/ai/transcribe", new Blob(chunks, { type: rec.mimeType || type || "audio/webm" }));
    const text = (r.text ?? "").trim();
    onHeard?.(text);
    return text;
  })();
  return { done, cancel: () => { cancelled = true; stopNow(); }, finish: () => { manual = true; stopNow(); } };
}

/**
 * Listen once. `onHeard` gets the words as they come in; resolves with the final words, or "" on
 * silence. Rejects with a readable message if the microphone isn't allowed.
 */
export function listenOnce(onHeard?: (partial: string) => void, maxMs = 8000): { done: Promise<string>; cancel: () => void; finish?: () => void } {
  if (useRecorder()) return recordOnce(onHeard, maxMs);
  const C = RecCtor();
  if (!C) return { done: Promise.reject(new Error(canRecord() ? "Sign in to Glidepath (More → Account) to talk to the Copilot on this device. It's free." : "Voice isn't available in this browser. Tap the answers instead.")), cancel: () => undefined };
  const r = new C();
  r.lang = "en-US"; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
  let text = "", settled = false;
  let finish: (v: string) => void = () => undefined, fail: (e: Error) => void = () => undefined;
  const done = new Promise<string>((res, rej) => { finish = res; fail = rej; });
  const end = (v: string) => { if (!settled) { settled = true; clearTimeout(timer); finish(v); } };
  const timer = setTimeout(() => { try { r.stop(); } catch { /* already stopped */ } }, maxMs);
  r.onresult = (e) => {
    let all = "";
    for (let i = 0; i < e.results.length; i++) all += e.results[i]![0]!.transcript;
    text = all.trim(); onHeard?.(text);
    if (e.results[e.results.length - 1]!.isFinal) { try { r.stop(); } catch { /* fine */ } }
  };
  r.onerror = (e) => {
    if (settled) return;
    if (e.error === "service-not-allowed" && canRecord() && activeAccount()) {
      // Home Screen apps on iPad: the browser's recognizer is off; record and transcribe instead.
      settled = true; clearTimeout(timer);
      const alt = recordOnce(onHeard, maxMs); alt.done.then(finish, fail);
    }
    else if (e.error === "not-allowed" || e.error === "service-not-allowed") { settled = true; clearTimeout(timer); fail(new Error("Glidepath isn't allowed to use the microphone. Allow it in your browser's settings for this site.")); }
    else if (e.error === "no-speech" || e.error === "aborted") end("");
  };
  r.onend = () => end(text);
  try { r.start(); } catch { end(""); }
  return { done, cancel: () => { try { r.abort(); } catch { /* fine */ } end(""); }, finish: () => { try { r.stop(); } catch { /* fine */ } } };
}
