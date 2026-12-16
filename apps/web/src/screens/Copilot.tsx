/**
 * Copilot: a first officer that watches the flight with you.
 *  - Built-in (no AI needed): alerts, quick answers and spoken callouts,
 *    all computed from live data.
 *  - Glidepath AI for any question, free for signed-in pilots (Cloudflare Workers AI
 *    through the account service, capped to the free daily allowance).
 *  - Or your own model through the Bridge (Ollama on your PC, or your own key), which
 *    takes priority when it is set up. All grounded in the same live facts.
 */

import { handleRequest } from "../data/hands";
import { canListen, listenOnce, voiceNeedsAccount } from "../data/firstOfficer";
import { playChime } from "../data/chimes";
import { previewVoice, voiceChoice, warmVoice } from "../data/voice";
import { VOICES } from "../data/voicePack";
import { useEffect, useRef, useState } from "react";
import { copilotAnswer, QUICK_QUESTIONS, type QuickQuestion } from "@glidepath/flight-engine";
import { Icon, Notice, Section } from "../components/ui";
import { activeBridge } from "../data/bridge";
import { factsFor, speakTest, useCopilot } from "../data/copilot";
import { settingsStore, useApp, useSettings } from "../data/store";
import { fuel } from "../data/derive";
import type { CopilotSnapshot } from "@glidepath/flight-engine";
import { addCopilotLines, clearCopilotChat, copilotChat, glidepathAiStatus, streamGlidepathAi, useCloud, type ChatLine } from "../data/cloud";

interface Msg { role: "user" | "assistant"; content: string; by: "copilot" | "ai" | "error"; /** What the AI gets, when it differs from the shown text. */ send?: string; /** Where a line from the account came from (ipad, phone, pc, sim). */ src?: string | null }
const SRC_LABEL: Record<string, string> = { sim: "✈ In the cockpit", ipad: "iPad", phone: "Phone", pc: "PC" };
const fromLine = (l: ChatLine): Msg => ({ role: l.who === "you" ? "user" : "assistant", content: l.text, by: "ai", src: l.src });
interface AiStatus { configured: boolean; provider: "ollama" | "openai" | null; baseUrl: string | null; model: string | null; hasKey: boolean; reachable: boolean | null; models: string[]; message: string | null }

const PRESETS = [
  { id: "ollama", label: "Ollama on this PC", note: "Free and private. Install from ollama.com, then run: ollama pull llama3.2", provider: "ollama" as const, baseUrl: "http://127.0.0.1:11434", needsKey: false },
  { id: "gemini", label: "Google Gemini", note: "Free tier with your own key from Google AI Studio.", provider: "openai" as const, baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", needsKey: true },
  { id: "groq", label: "Groq", note: "Free tier with your own key from console.groq.com.", provider: "openai" as const, baseUrl: "https://api.groq.com/openai/v1", needsKey: true },
  { id: "openrouter", label: "OpenRouter", note: "Many models, some free, with your own key.", provider: "openai" as const, baseUrl: "https://openrouter.ai/api/v1", needsKey: true },
  { id: "custom", label: "Other", note: "Any OpenAI-compatible endpoint (LM Studio, vLLM…).", provider: "openai" as const, baseUrl: "", needsKey: false },
];

/** One-tap questions for the AI: about the flight in progress, or about Glidepath itself. */
const AI_FLIGHT_PROMPTS = ["Brief my arrival", "What should I do next?", "How do I fly a smooth landing here?"];
const AI_HELP_PROMPTS = ["How do I connect my iPad?", "How is my landing graded?", "What can Remote do?"];

/** One saved conversation per flight (and one for "no flight"), for this session. */
const chatKey = (flightId: string | null) => `glidepath.copilot.${flightId ?? "none"}`;
function loadChat(flightId: string | null): Msg[] {
  try { const v = JSON.parse(sessionStorage.getItem(chatKey(flightId)) ?? "[]") as Msg[]; return Array.isArray(v) ? v : []; } catch { return []; }
}
function saveChat(flightId: string | null, msgs: Msg[]) {
  try { sessionStorage.setItem(chatKey(flightId), JSON.stringify(msgs.filter((m) => m.content).slice(-40))); } catch { /* private mode or full */ }
}

function guessQuestion(q: string): QuickQuestion | null {
  const t = q.toLowerCase();
  if (/descen|tod|top of|start down/.test(t)) return "descent";
  if (/fuel|burn|reserve/.test(t)) return "fuel";
  if (/runway|rwy|land on/.test(t)) return "runway";
  if (/weather|metar|wind|vis|cloud|qnh|temperature/.test(t)) return "weather";
  if (/landing|touchdown|butter|grade/.test(t)) return "landing";
  if (/eta|arriv|on time|late|early|when.*(land|gate)|how long/.test(t)) return "arrival";
  if (/status|how.?s it going|how is (the|my) flight|where are we|progress/.test(t)) return "status";
  return null;
}

type Rec = { start: () => void; stop: () => void; abort: () => void; lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const RecCtor = (): (new () => Rec) | null => { const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; };
const READ_KEY = "glidepath.copilotRead";

/**
 * Push to talk: tap the mic and ask out loud. Uses the device's speech recognition, or on an iPad
 * Home Screen app (where that's switched off) records and lets Glidepath AI write it down.
 */
function useMic(onText: (t: string) => void) {
  const [on, setOn] = useState(false);
  const [heard, setHeard] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const cur = useRef<{ cancel: () => void; finish?: () => void } | null>(null);
  const supported = canListen() || voiceNeedsAccount();
  const start = () => {
    if (on) return;
    if (voiceNeedsAccount()) { setErr("Sign in to Glidepath (More → Account) to talk to the Copilot on this device. It's free."); return; }
    try { speechSynthesis.cancel(); } catch { /* no voice */ }
    setErr(null); setOn(true); setHeard("");
    const l = listenOnce((t) => setHeard(t), 9000); cur.current = l;
    l.done.then((t) => { setOn(false); setHeard(""); if (t.trim()) onText(t.trim()); else setErr("Didn't hear anything. Try again."); },
      (e) => { setOn(false); setHeard(""); setErr((e as Error).message); });
  };
  const stop = () => { if (cur.current?.finish) cur.current.finish(); else { cur.current?.cancel(); setOn(false); } };
  return { supported, on, heard, err, start, stop };
}

function speak(text: string) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[•✦]/g, "").replace(/\n+/g, ". ").slice(0, 600));
    u.rate = 1.04; speechSynthesis.speak(u);
  } catch { /* no voice on this device */ }
}

/** What matters right now, at a glance. */
function CopilotNow({ snap, live }: { snap: CopilotSnapshot; live: boolean }) {
  const { fuelUnit } = useSettings();
  if (!live) return null;
  const min = (ms: number | null | undefined) => (ms == null ? null : Math.max(0, Math.round(ms / 60000)));
  const t = snap.timings;
  const next = !snap.airborne && t?.toTakeoffMs != null ? { k: "Takeoff", v: min(t.toTakeoffMs) }
    : snap.tod && !snap.tod.pastTod && snap.tod.minutesToTod != null ? { k: "Top of descent", v: Math.round(snap.tod.minutesToTod) }
    : t?.toLandingMs != null ? { k: "Landing", v: min(t.toLandingMs) } : t?.toGateMs != null ? { k: "At the gate", v: min(t.toGateMs) } : null;
  const fa = snap.fuelAtDestinationKg, fp = snap.plannedLandingFuelKg;
  const fuelTone = fa == null ? "" : fp != null && fa < fp * 0.85 ? "bad" : fp != null && fa < fp ? "warn" : "ok";
  const w = snap.arrivalWeather;
  const phase = snap.phase.replace(/_/g, " ").toLowerCase();
  return (
    <div className="cp-now" role="group" aria-label="Right now">
      <div className="cp-n"><em>Phase</em><b className="cap">{phase}</b><span>{snap.altFt != null ? `${Math.round(snap.altFt).toLocaleString()} ft` : ""}{snap.gsKt != null ? ` · ${Math.round(snap.gsKt)} kt` : ""}</span></div>
      <div className="cp-n"><em>Next</em><b>{next ? (next.v === 0 ? "Now" : `${next.v} min`) : "—"}</b><span>{next?.k ?? "Nothing due"}</span></div>
      <div className={`cp-n ${fuelTone}`}><em>Fuel at {snap.arrival ?? "arrival"}</em><b>{fa == null ? "—" : fuel(fa, fuelUnit)}</b><span>{fp != null ? `planned ${fuel(fp, fuelUnit)}` : "no plan figure"}</span></div>
      <div className={`cp-n ${t?.arrival?.tone === "late" ? "warn" : t?.arrival ? "ok" : ""}`}><em>Arrival</em><b>{t?.arrival?.label ?? "—"}</b><span>{w ? `${w.icao} ${w.windDir === null ? "" : w.windDir === "VRB" ? "VRB" : String(w.windDir).padStart(3, "0")}/${w.windKt ?? "—"}${w.gustKt ? `G${w.gustKt}` : ""}${w.qnhHpa ? ` · Q${w.qnhHpa}` : ""}` : "No weather yet"}</span></div>
    </div>
  );
}

export function CopilotScreen() {
  const { snapshot, alerts, live } = useCopilot();
  const mode = useApp((s) => s.mode);
  const s = useSettings();
  // The conversation survives switching screens (for this session and this flight).
  const flightKey = live.flight?.id ?? null;
  const [msgs, setMsgs] = useState<Msg[]>(() => loadChat(flightKey));
  const chatFor = useRef(flightKey);
  const signedNow = useRef(false);
  useEffect(() => {
    // When the flight changes (or appears after connecting), show that flight's conversation instead of saving over it.
    // Signed in, the conversation is the account's (the same on every device and in the cockpit), so a
    // flight appearing doesn't swap it out.
    if (chatFor.current !== flightKey) { chatFor.current = flightKey; if (!signedNow.current) setMsgs(loadChat(flightKey)); return; }
    saveChat(flightKey, msgs);
  }, [msgs, flightKey]);
  const [input, setInput] = useState("");
  const [readAloud, setReadAloud] = useState(() => { try { return localStorage.getItem(READ_KEY) === "1"; } catch { return false; } });
  const toggleRead = () => { const v = !readAloud; setReadAloud(v); try { localStorage.setItem(READ_KEY, v ? "1" : "0"); } catch { /* fine */ } if (!v) { try { speechSynthesis.cancel(); } catch { /* none */ } } };
  const spoken = useRef(-1);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const bridge = mode === "bridge" ? activeBridge() : null;

  useEffect(() => {
    if (!bridge) { setAi(null); return; }
    bridge.get<AiStatus>("/api/ai/status").then(setAi).catch(() => setAi(null));
  }, [mode]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs]);
  // Read each finished answer aloud, once.
  useEffect(() => {
    const i = msgs.length - 1, m = msgs[i];
    if (!readAloud || !m || m.role !== "assistant" || !m.content || busy || spoken.current === i) return;
    spoken.current = i; speak(m.content);
  }, [msgs, busy, readAloud]);
  useEffect(() => {
    if (live.flight) setMsgs((m) => (m.length === 0 ? [{ role: "assistant", content: copilotAnswer("status", snapshot), by: "copilot" }] : m));
  }, [live.flight?.id]);

  const ownAi = !!(bridge && ai?.configured && ai.reachable);
  // Glidepath AI: free for signed-in pilots.
  const cloud = useCloud();
  const signed = !!(cloud.active && cloud.accounts.some((a) => a.slot === cloud.active));
  signedNow.current = signed;
  const [gpLeft, setGpLeft] = useState<number | null>(null);
  const [gpOff, setGpOff] = useState(false);
  useEffect(() => {
    if (!signed) { setGpLeft(null); return; }
    glidepathAiStatus().then((st) => { setGpOff(!st.available); setGpLeft(st.left); }).catch(() => setGpOff(false));
  }, [signed, cloud.active]);
  const gpReady = signed && !gpOff && !ownAi;

  // Signed in: the conversation lives in the account, so the iPad, the PC and the cockpit panel in
  // MSFS all show the same one. Lines from other places arrive every few seconds.
  const synced = useRef(0), lastId = useRef(0), busyRef = useRef(false); busyRef.current = busy;
  useEffect(() => {
    if (!signed) return;
    let on = true;
    copilotChat().then((lines) => {
      if (!on || !lines.length) return;
      lastId.current = lines.at(-1)!.id;
      const m = lines.map(fromLine); synced.current = m.length; setMsgs(m);
    }).catch(() => undefined);
    const t = setInterval(() => {
      if (busyRef.current || document.hidden) return;
      copilotChat(lastId.current).then((lines) => {
        if (!on || !lines.length) return;
        lastId.current = lines.at(-1)!.id;
        setMsgs((cur) => { const n = [...cur, ...lines.map(fromLine)]; synced.current += lines.length; return n; });
      }).catch(() => undefined);
    }, 6000);
    return () => { on = false; clearInterval(t); };
  }, [signed, cloud.active]);
  // After each answer: save what's new here to the account.
  useEffect(() => {
    if (!signed || busy || msgs.length <= synced.current) return;
    // Real exchanges only: not the automatic status greeting shown before the first question.
    const firstQ = msgs.findIndex((m) => m.role === "user");
    const fresh = msgs.slice(synced.current).filter((m, k) => m.content.trim() && m.by !== "error" && !(firstQ < 0 || synced.current + k < firstQ));
    const upTo = msgs.length;
    if (!fresh.length) { synced.current = upTo; return; }
    addCopilotLines(fresh.map((m) => ({ who: m.role === "user" ? "you" as const : "fo" as const, text: m.content }))).then((lines) => {
      synced.current = upTo; if (lines.length) lastId.current = Math.max(lastId.current, lines.at(-1)!.id);
    }).catch(() => undefined);
  }, [msgs, busy, signed]);
  const aiReady = ownAi || gpReady;
  const facts = () => (live.flight ? factsFor(snapshot, { aircraft: live.flight?.aircraft?.icaoType ?? live.flight?.aircraft?.title, callsign: live.plan?.callsign ?? live.flight?.callsign, route: live.plan?.route }) : {});

  const ask = async (text: string, quick?: QuickQuestion, send?: string, builtin?: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    const history: Msg[] = [...msgs, { role: "user" as const, content: q, by: "copilot" as const, ...(send ? { send } : {}) }];
    setMsgs(history);
    // A cockpit request ("flaps two", "gear up", "landing lights on"): the copilot does it.
    if (!quick) {
      const act = await handleRequest(q).catch((e: Error) => ({ ok: false, say: e.message }));
      if (act) { setMsgs([...history, { role: "assistant", content: act.say, by: "copilot" }]); return; }
    }
    if (quick || !aiReady) {
      if (!quick && builtin) {
        // Prepared from real data (e.g. the review's coaching); AI can say more when signed in.
        setMsgs([...history, { role: "assistant", content: builtin + (signed ? "" : "\n\nSign in (free) and Glidepath AI can go into more detail and answer follow-ups."), by: "copilot" }]);
        return;
      }
      if (!quick && /improve|better|tips?\b|coach|work on|mistake|how did i (do|fly)|feedback/i.test(q)) {
        const fl = live.flight;
        let cached: string | null = null;
        try { cached = fl ? sessionStorage.getItem(`glidepath.coach.${fl.id}`) : null; } catch { /* private mode */ }
        const fpm = fl?.landings?.at(-1)?.touchdownVsFpm;
        const text = cached ?? (fpm != null ? `Your touchdown was ${Math.round(Math.abs(fpm))} fpm (about 60 to 180 is smooth in an airliner). ` : "") + `For smoother landings in the sim:\n• Be stable by 1,000 ft: configured, on speed, on the 3° path (about 5 × groundspeed in fpm).\n• Keep the descent rate steady to about 30 ft, then a small 2 to 3° flare.\n• Aim 1,000 to 2,000 ft past the threshold, and lower the nose gently after touchdown.`;
        setMsgs([...history, { role: "assistant", content: text + (signed ? "" : "\n\nSign in (free) and Glidepath AI can go into more detail and answer follow-ups."), by: "copilot" }]);
        return;
      }
      const g = quick ?? guessQuestion(q);
      if (!quick && !g) {
        setMsgs([...history, { role: "assistant", content: live.flight
          ? `Built in, I can answer these straight from the sim: when to start down, fuel, arrival time, weather at arrival, the runway, your landing and how the flight is going.${signed ? "" : " Sign in (free) and Glidepath AI answers anything else, in plain words."}`
          : signed ? "Glidepath AI isn't available right now. Built-in answers need a flight running." : "Sign in (Account, it's free) and Glidepath AI can answer anything: how to use Glidepath, procedures, technique. Built-in answers need a flight running.", by: "copilot" }]);
        return;
      }
      if (!live.flight && !quick) {
        setMsgs([...history, { role: "assistant", content: signed ? "Glidepath AI isn't available right now. Built-in answers need a flight running." : "Sign in (Account, it's free) and Glidepath AI can answer anything: how to use Glidepath, procedures, technique. Built-in answers need a flight running.", by: "copilot" }]);
        return;
      }
      const answer = copilotAnswer(g!, snapshot);
      setMsgs([...history, { role: "assistant", content: answer, by: "copilot" }]);
      return;
    }
    setBusy(true);
    let acc = "";
    setMsgs([...history, { role: "assistant", content: "", by: "ai" }]);
    const convo = history.filter((m) => m.by !== "error").map((m) => ({ role: m.role, content: m.send ?? m.content }));
    if (gpReady) {
      try {
        const r = await streamGlidepathAi(convo, facts(), (t) => { acc += t; setMsgs([...history, { role: "assistant", content: acc, by: "ai" }]); });
        if (r.left != null) setGpLeft(r.left);
      } catch (e) {
        const fallback = live.flight ? ` Here's what I can tell from the data: ${copilotAnswer(guessQuestion(q) ?? "status", snapshot)}` : "";
        // Keep any words that already arrived; add why it stopped.
        setMsgs([...history, { role: "assistant", content: acc ? `${acc}\n\n(${(e as Error).message})` : `${(e as Error).message}${fallback}`, by: acc ? "ai" : "error" }]);
      } finally { setBusy(false); }
      return;
    }
    try {
      await bridge!.stream("/api/ai/chat", {
        messages: convo,
        facts: facts(),
      }, (t) => { acc += t; setMsgs([...history, { role: "assistant", content: acc, by: "ai" }]); });
      if (!acc) setMsgs([...history, { role: "assistant", content: "The model returned an empty answer.", by: "error" }]);
    } catch (e) {
      setMsgs([...history, { role: "assistant", content: `${(e as Error).message} Here's what I can tell from the data: ${copilotAnswer(guessQuestion(q) ?? "status", snapshot)}`, by: "error" }]);
    } finally {
      setBusy(false);
    }
  };

  const mic = useMic((t) => void ask(t));

  // A question handed over from elsewhere (the flight review's "How do I improve?").
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current || (signed && gpLeft === null && !gpOff)) return; // wait until we know which AI answers
    let q: { show: string; send: string; builtin?: string } | null = null;
    try { const v = sessionStorage.getItem("glidepath.ask"); sessionStorage.removeItem("glidepath.ask"); if (v) q = JSON.parse(v); } catch { /* private mode or old value */ }
    if (q?.show) { handed.current = true; void ask(q.show, undefined, q.send, q.builtin); }
  }, [signed, gpLeft, gpOff, ai]);

  return (
    <div className="stack">
      <div className="between wrap">
        <div>
          <h1 className="title">Copilot</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>Your right seat. Ask it anything about this flight.</p>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
        {msgs.length > 1 && !busy && <button className="btn small ghost" onClick={() => { if (signed) { void clearCopilotChat().catch(() => undefined); synced.current = 0; lastId.current = 0; setMsgs([]); return; } setMsgs(live.flight ? [{ role: "assistant", content: copilotAnswer("status", snapshot), by: "copilot" }] : []); }}>New chat</button>}
        <button className={`btn small${readAloud ? " on" : ""}`} aria-pressed={readAloud} onClick={toggleRead} title="Speak each answer out loud">{readAloud ? "Reading answers" : "Read answers aloud"}</button>
        <span className={`pill ${aiReady ? "live" : ""}`}><span className="dot" />{ownAi ? `AI: ${ai!.model}` : gpReady ? `Glidepath AI${gpLeft != null ? ` · ${gpLeft} left today` : ""}` : "Built-in copilot"}</span>
        </div>
      </div>

      <CopilotNow snap={snapshot} live={!!live.flight} />

      <div className="copilot-grid">
        <section className="glass strong chat" aria-label="Conversation">
          <div className="chat-log" role="log" aria-live="polite">
            {msgs.length === 0 && (
              <div className="chat-empty">
                                <div className="h2">{live.flight || aiReady ? "What do you need?" : "Nobody to talk about yet"}</div>
                <p className="muted">{live.flight ? "Tap a question or type one." : aiReady ? "Ask about Glidepath, procedures or technique. Start a flight and I'll answer about it too." : "Start a flight, or run the demo from Home."}</p>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`bubble ${m.role} ${m.by}`}>
                {m.role === "assistant" && <span className="who">{m.by === "ai" ? "Copilot (AI)" : "Copilot"}</span>}
                {m.src && SRC_LABEL[m.src] && <span className="src">{SRC_LABEL[m.src]}</span>}
                <p>{m.content ? <>{m.content}{busy && i === msgs.length - 1 && m.by === "ai" && <span className="ai-caret" aria-hidden="true" />}</> : <span className="typing" aria-label="Thinking"><i /><i /><i /></span>}</p>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="chips" role="group" aria-label="Quick questions">
            {QUICK_QUESTIONS.map((q) => (
              <button key={q.id} className="chip-btn" onClick={() => void ask(q.label, q.id)} disabled={!live.flight}>{q.label}</button>
            ))}
            {aiReady && (live.flight ? AI_FLIGHT_PROMPTS : AI_HELP_PROMPTS).map((t) => (
              <button key={t} className="chip-btn ai" onClick={() => void ask(t)} disabled={busy}>{t}</button>
            ))}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
            <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={mic.on ? "Listening…" : aiReady ? (live.flight ? "When do we start down?" : "How do I connect my iPad?") : "Descent, fuel, runway…"} aria-label="Your question" disabled={!live.flight && !aiReady} />
            {mic.supported && (live.flight || aiReady) && <button type="button" className={`btn mic${mic.on ? " on" : ""}`} aria-label={mic.on ? "Stop listening" : "Ask by voice"} aria-pressed={mic.on} onClick={() => (mic.on ? mic.stop() : mic.start())} disabled={busy}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>}
            <button className={`btn primary send${busy ? " busy" : ""}`} type="submit" disabled={busy || !input.trim()} aria-label="Send" aria-busy={busy}>{Icon.send()}</button>
          </form>
          {(mic.on || mic.heard) && <p className="cp-heard" aria-live="polite"><span className="cp-wave" aria-hidden><i /><i /><i /><i /></span>{mic.heard || "Listening…"}</p>}
          {mic.err && <p className="faint" style={{ fontSize: 12.5, margin: "8px 4px 0", color: "#FFB340" }}>{mic.err}</p>}
          {!aiReady && !signed ? <p className="faint" style={{ fontSize: 12, margin: "8px 4px 0" }}>Answers come straight from the sim. <a href="#/account">Sign in</a> (free) and Glidepath AI answers anything, in plain words.</p> : null}
          {gpReady ? <p className="faint" style={{ fontSize: 12, margin: "8px 4px 0" }}>Glidepath AI sees your question and this flight's numbers, not your account. Glidepath doesn't store them. Free: {gpLeft ?? 40} questions a day.</p> : null}
        </section>

        <div className="stack">
          <Section title="Watching" right={<span className="faint" style={{ fontSize: 12.5 }}>{alerts.length ? `${alerts.length} to check` : "Quiet"}</span>}>
            {alerts.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>{live.flight ? "Nothing to flag." : "Nothing running yet."}</p>
            ) : (
              <div className="alerts">{alerts.map((a) => (
                <div key={a.id} className={`alert ${a.level}`}><b>{a.title}</b><span>{a.detail}</span></div>
              ))}</div>
            )}
          </Section>

          <Section title="Cabin chimes">
            <label className="between" style={{ padding: "2px 0 8px" }}>
              <span>Play cabin chimes</span>
              <input className="switch" type="checkbox" checked={!!s.cabinChimes} onChange={(e) => { settingsStore.set({ cabinChimes: e.target.checked }); if (e.target.checked) playChime("double"); }} />
            </label>
            <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>The cabin's "ding-dong" before take-off, at top of descent and at the gate, and a single chime passing 10,000 ft and on approach. Made on this device; keep it open (and not muted) to hear them.</p>
          </Section>

          <VoicePicker />

          <Section title="Talking First Officer">
            <label className="between" style={{ padding: "2px 0 8px" }}>
              <span>Talk to your First Officer</span>
              <input className="switch" type="checkbox" checked={!!s.firstOfficer} onChange={(e) => { settingsStore.set({ firstOfficer: e.target.checked }); if (e.target.checked) speakTest("First Officer here. Tap the microphone to talk to me."); }} />
            </label>
            <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>A microphone button on every screen. Say "before start checklist" and it reads each item, you answer "set" or "checked", and it checks the sim agrees. Ask "when do we start down?", "fuel check" or "how was my landing?". It also makes the take-off and landing calls ("thrust set", "V1", "rotate", "positive climb", "spoilers", "decel", "seventy knots"), the approach (one thousand, stable, minimums, glidepath) and reads out top of descent and other flight messages. Listening is handled by your device's browser; on an iPad Home Screen app, where that's switched off, your words are written down by Glidepath AI (sign in, free; the recording isn't kept).</p>
            <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>He has hands too: say or type "flaps two", "gear up", "parking brake set", "landing lights on", "heading two seven zero" or "flight level three five zero", and in a checklist "you do it". He uses the sim's standard controls; default aircraft follow them all, study-level add-ons (PMDG, Fenix, FSLabs) may ignore some, and he tells you when the aircraft didn't react. With your takeoff numbers from Performance he also calls "V1" and "rotate".</p>
            {s.firstOfficer && (
              <label className="between" style={{ padding: "10px 0 4px", gap: 12 }}>
                <span><b>Like a real FO</b><br /><span className="faint" style={{ fontSize: 12.5 }}>He also does standard duties by himself: "positive rate, gear up" and raises it, landing lights off and on at 10,000 ft, and after landing: strobes off, landing lights off, flaps up.</span></span>
                <input className="switch" type="checkbox" checked={!!s.foDuties} onChange={(e) => settingsStore.set({ foDuties: e.target.checked })} />
              </label>
            )}
          </Section>

          <Section title="Spoken callouts">
            <label className="between" style={{ padding: "2px 0 8px" }}>
              <span>Speak callouts on this device</span>
              <input className="switch" type="checkbox" checked={s.voiceCallouts} onChange={(e) => { settingsStore.set({ voiceCallouts: e.target.checked }); if (e.target.checked) speakTest(); }} />
            </label>
            <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Phase changes, two minutes to descent, and the radio altimeter calls from 2500 down to 10 in the aircraft's own voice. Made on this device; nothing leaves it.</p>
          </Section>

          <AiSetup ai={ai} setAi={setAi} bridge={!!bridge} />
        </div>
      </div>
    </div>
  );
}

function AiSetup({ ai, setAi, bridge }: { ai: AiStatus | null; setAi: (s: AiStatus) => void; bridge: boolean }) {
  const initial = PRESETS.find((p) => p.baseUrl && p.baseUrl === ai?.baseUrl) ?? (ai?.provider === "ollama" ? PRESETS[0]! : ai ? PRESETS[4]! : PRESETS[0]!);
  const [preset, setPreset] = useState(initial.id);
  const p = PRESETS.find((x) => x.id === preset)!;
  const [baseUrl, setBaseUrl] = useState(ai?.baseUrl ?? p.baseUrl);
  const [model, setModel] = useState(ai?.model ?? "");
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (ai) { setModel(ai.model ?? ""); setBaseUrl(ai.baseUrl ?? p.baseUrl); } }, [ai?.model, ai?.baseUrl]);

  if (!bridge) {
    return (
      <Section title="Your own AI model (optional)">
        <p className="muted" style={{ margin: 0 }}>Signed in, Copilot already uses Glidepath AI for free. Prefer your own? Plug a model into your Bridge: Ollama on your PC (free, stays on your PC) or your own Gemini or Groq key. Connect the Bridge first.</p>
      </Section>
    );
  }
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const b = activeBridge()!;
      const st = await b.post<AiStatus>("/api/ai/config", { provider: p.provider, baseUrl: p.id === "custom" ? baseUrl : p.baseUrl, model, apiKey: key || undefined });
      setAi(st); setKey("");
      if (st.reachable === false) setErr(st.message ?? "Couldn't reach the model.");
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Section title="Your own AI model (optional)" right={ai?.reachable ? <span className="pill live"><span className="dot" />Connected</span> : ai?.reachable === false ? <span className="pill bad"><span className="dot" />Not reachable</span> : undefined}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="seg wrap-seg">{PRESETS.map((x) => <button key={x.id} className={preset === x.id ? "on" : ""} onClick={() => { setPreset(x.id); setBaseUrl(x.baseUrl); }}>{x.label}</button>)}</div>
        <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>{p.note}</p>
        {p.id === "custom" && <div className="field"><label htmlFor="ai-url">Address</label><input id="ai-url" className="input" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="http://127.0.0.1:1234/v1" /></div>}
        <div className="field">
          <label htmlFor="ai-model">Model</label>
          {ai?.models.length ? (
            <select id="ai-model" className="input" value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Choose a model</option>
              {ai.models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : <input id="ai-model" className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder={p.id === "ollama" ? "llama3.2" : "model name from your provider"} />}
        </div>
        {(p.needsKey || p.id === "custom") && (
          <div className="field">
            <label htmlFor="ai-key">API key</label>
            <input id="ai-key" className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={ai?.hasKey ? "Saved on your PC. Leave blank to keep it." : "Paste your key"} />
          </div>
        )}
        <div className="row"><button className="btn primary" onClick={() => void save()} disabled={saving || !model}>{saving ? "Checking…" : "Save and test"}</button></div>
        {err ? <Notice>{err}</Notice> : ai?.message ? <Notice info>{ai.message}</Notice> : null}
        <p className="faint" style={{ fontSize: 12, margin: 0 }}>Your key is stored only on your simulator PC and is never sent back to this app. The model sees this flight's data, not your account.</p>
      </div>
    </Section>
  );
}

/** Who your first officer is: a recorded voice (real, natural speech) or this device's own voice. */
function VoicePicker() {
  const s = useSettings();
  const cur = s.copilotVoice ?? voiceChoice();
  const [busy, setBusy] = useState<string | null>(null);
  const [miss, setMiss] = useState(false);
  const pick = async (id: string) => {
    settingsStore.set({ copilotVoice: id });
    if (id === "device") { speakTest("This is your device's own voice."); return; }
    setBusy(id); setMiss(false);
    const ok = await previewVoice(id);
    setBusy(null); if (!ok) setMiss(true);
    void warmVoice(id);
  };
  return (
    <Section title="Copilot voice">
      <div className="voice-pick">
        {VOICES.map((v) => (
          <button key={v.id} className={`voice-card${cur === v.id ? " on" : ""}`} aria-pressed={cur === v.id} onClick={() => void pick(v.id)}>
            <span className="vc-ic" aria-hidden>{busy === v.id ? <span className="vc-wave"><i /><i /><i /><i /></span> : <Icon.headset />}</span>
            <span className="vc-t"><b>{v.name}</b><span>{v.accent} first officer</span></span>
          </button>
        ))}
        <button className={`voice-card${cur === "device" ? " on" : ""}`} aria-pressed={cur === "device"} onClick={() => void pick("device")}>
          <span className="vc-ic" aria-hidden><Icon.speaker /></span>
          <span className="vc-t"><b>This device</b><span>Your iPad or computer's voice</span></span>
        </button>
      </div>
      {cur !== "device" && (
        <label className="between" style={{ padding: "12px 0 6px" }}>
          <span><b>Headset sound</b><br /><span className="faint" style={{ fontSize: 12.5 }}>His voice comes through the interphone, with the key click and a little hiss. Off: clean studio sound.</span></span>
          <input className="switch" type="checkbox" checked={s.interphone !== false} onChange={(e) => { settingsStore.set({ interphone: e.target.checked }); void previewVoice(cur); }} />
        </label>
      )}
      {miss && <p className="faint" style={{ fontSize: 12.5, margin: "6px 0 0" }}>Couldn't load his voice just now (it downloads once, then works offline). Check your internet and tap again.</p>}
      <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Tap a voice to hear it. Real recorded speech for every callout and checklist, plus the aircraft's own voice for radio altitude calls. Free, no account, and it works offline once loaded. Long answers he hasn't recorded use your device's voice.</p>
    </Section>
  );
}
