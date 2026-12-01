/**
 * Talking First Officer.
 *  - Tap the mic and talk: "Glidepath, before start checklist", "when do we start down?",
 *    "fuel check", "how was my landing?". Anything else goes to Glidepath AI if you're signed in.
 *  - Checklists are challenge and response: it reads the item, you answer ("set", "checked").
 *    Items the sim reports are cross-checked: answer "set" with the parking brake off and it says so.
 *  - Callouts on the runway: "eighty knots", "positive rate", and "seventy knots" after landing.
 *  - Hands-free: it keeps listening for "Glidepath, …" where the browser allows it.
 * Every answer comes from live flight data; nothing is made up.
 */
import { useEffect, useRef, useState } from "react";
import { copilotAnswer } from "@glidepath/flight-engine";
import { askGlidepathAi, signedIn } from "../data/cloud";
import { familyFor, lists, load, tickItem, type List } from "../data/checklists";
import { factsFor, useCopilot } from "../data/copilot";
import { canHandsFree, canListen, hasWake, hush, listenOnce, parseCommand, parseReply, say, type Reply, voiceNeedsAccount } from "../data/firstOfficer";
import { settingsStore, useSettings } from "../data/store";

type Line = { who: "you" | "fo"; text: string };
type Run = { list: List; i: number; checked: number } | null;

export function FirstOfficer() {
  const { firstOfficer, foHandsFree } = useSettings();
  const { snapshot, live: L } = useCopilot();
  const snap = useRef(snapshot); snap.current = snapshot;
  const frameRef = useRef(L.frame); frameRef.current = L.frame;
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "listening" | "speaking" | "thinking">("idle");
  const [heard, setHeard] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [run, setRun] = useState<Run>(null);
  const [err, setErr] = useState<string | null>(null);
  const waiter = useRef<((r: Reply) => void) | null>(null);
  const cancelListen = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const stopAll = useRef(false);

  const family = familyFor(L.flight?.aircraft?.icaoType ?? L.plan?.aircraftIcao ?? L.flight?.aircraft?.title) ?? load().family ?? "airbus";
  const all = lists(family);
  const push = (l: Line) => setLines((x) => [...x.slice(-5), l]);
  const speak = async (text: string) => {
    push({ who: "fo", text }); setState("speaking");
    await say(text.replace(/\s*\/\s*/g, " or ").replace(/&/g, " and "));
    setState("idle");
  };

  /** Listen once; "" if nothing was heard or voice isn't available. */
  const hear = async (): Promise<string> => {
    if (!canListen()) return "";
    setState("listening"); setHeard(""); setErr(null);
    const h = listenOnce((p) => setHeard(p));
    cancelListen.current = h.cancel;
    try { const t = await h.done; if (t) push({ who: "you", text: t }); return t; }
    catch (e) { setErr((e as Error).message); return ""; }
    finally { cancelListen.current = null; setState("idle"); setHeard(""); }
  };

  /** Wait for a checklist answer: by voice, or the buttons. */
  const answer = (): Promise<Reply> => new Promise((resolve) => {
    let settled = false;
    const take = (r: Reply) => { if (settled) return; settled = true; waiter.current = null; cancelListen.current?.(); resolve(r); };
    waiter.current = take;
    if (!canListen()) return;
    void (async () => {
      for (let tries = 0; tries < 3 && !settled; tries++) {
        const t = await hear();
        if (settled) return;
        const r = parseReply(t);
        if (r) { take(r); return; }
      }
    })();
  });

  const runChecklist = async (list: List) => {
    stopAll.current = false;
    setRun({ list, i: 0, checked: 0 });
    await speak(`${list.title} checklist.`);
    let checked = 0;
    for (let i = 0; i < list.items.length; i++) {
      if (stopAll.current) break;
      const it = list.items[i]!;
      setRun({ list, i, checked });
      let tries = 0;
      for (;;) {
        await speak(it.text);
        const r = await answer();
        if (r === "stop" || stopAll.current) { stopAll.current = true; break; }
        if (r === "repeat") continue;
        if (r === "skip") break;
        // cross-check with the sim where it reports this item
        const f = frameRef.current;
        const ok = it.auto && f ? it.auto(f) : null;
        if (ok === false && tries < 1) { tries++; await speak(`Check. ${it.text} doesn't show ${it.value.toLowerCase()}.`); continue; }
        tickItem(list.id, i, L.flight?.id ?? null, family); checked++;
        break;
      }
    }
    setRun(null);
    if (stopAll.current) { await speak("Checklist stopped."); return; }
    await speak(checked === list.items.length ? `${list.title} checklist complete.` : `${list.title} checklist complete, ${list.items.length - checked} item${list.items.length - checked > 1 ? "s" : ""} left open.`);
  };

  const handle = async (text: string, needWake: boolean) => {
    if (!text || (needWake && !hasWake(text))) return;
    const c = parseCommand(text, all);
    if (c.kind === "none") return;
    if (c.kind === "stop") { stopAll.current = true; hush(); waiter.current?.("stop"); return; }
    if (c.kind === "checklist") {
      const now = all.find((l) => l.phases.includes(L.phase));
      const list = c.id ? all.find((l) => l.id === c.id) : now;
      if (!list) { await speak("Which checklist? For example, before start checklist."); return; }
      await runChecklist(list); return;
    }
    if (c.kind === "question") { await speak(copilotAnswer(c.q, snap.current)); return; }
    if (!signedIn()) { await speak("I can do checklists, fuel, top of descent, arrival time, weather, runway and your landing. Sign in to ask me anything else."); return; }
    setState("thinking");
    try { const r = await askGlidepathAi([{ role: "user", content: text }], factsFor(snap.current, {})); await speak(r.answer.replace(/[*#_`]/g, "")); }
    catch (e) { await speak((e as Error).message || "I couldn't reach Glidepath AI just now."); }
  };

  /** The mic button: talk, or answer the checklist. */
  const tap = async () => {
    setOpen(true);
    if (waiter.current) { const t = await hear(); const r = parseReply(t); if (r) waiter.current?.(r); return; }
    if (state === "speaking") { hush(); setState("idle"); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      if (!canListen()) { setErr(voiceNeedsAccount() ? "Sign in to Glidepath (More → Account) to talk to your First Officer on this device. It's free." : "Voice isn't available in this browser. Ask with the buttons below."); return; }
      const t = await hear();
      if (t) await handle(t, false);
    } finally { busy.current = false; }
  };

  // Hands-free: keep listening for "Glidepath, …" (only between tasks).
  useEffect(() => {
    if (!firstOfficer || !foHandsFree || !canHandsFree()) return;
    let alive = true;
    void (async () => {
      while (alive) {
        if (busy.current || waiter.current || state === "speaking") { await new Promise((r) => setTimeout(r, 600)); continue; }
        busy.current = true;
        try { const t = await hear(); if (alive && t) await handle(t, true); }
        finally { busy.current = false; }
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => { alive = false; cancelListen.current?.(); };
  }, [firstOfficer, foHandsFree]); // eslint-disable-line react-hooks/exhaustive-deps

  // Runway callouts.
  const call = useRef({ eighty: false, posRate: false, seventy: false, wasAir: false, flight: "" });
  useEffect(() => {
    const f = L.frame; if (!firstOfficer || !f) return;
    const c = call.current, id = L.flight?.id ?? "";
    if (c.flight !== id) Object.assign(c, { eighty: false, posRate: false, seventy: false, wasAir: false, flight: id });
    const ias = f.speed.iasKt ?? 0, gnd = f.position.onGround;
    if (gnd && !c.wasAir && !c.eighty && ias >= 80) { c.eighty = true; void speak("Eighty knots."); }
    if (!gnd) c.wasAir = true;
    if (!gnd && !c.posRate && (f.speed.vsFpm ?? 0) > 300 && (f.position.altAglFt ?? 9999) < 400) { c.posRate = true; void speak("Positive rate."); }
    if (gnd && c.wasAir && !c.seventy && ias > 0 && ias <= 70) { c.seventy = true; void speak("Seventy knots."); }
  }, [L.frame, firstOfficer]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!firstOfficer) return null;
  const item = run ? run.list.items[run.i] : null;
  return (
    <div className={`fo${open ? " open" : ""}`} data-state={state}>
      {open && (
        <div className="fo-panel glass strong" role="dialog" aria-label="First Officer">
          <div className="between">
            <b>First Officer</b>
            <button className="fo-x" onClick={() => { setOpen(false); stopAll.current = true; hush(); waiter.current?.("stop"); cancelListen.current?.(); }} aria-label="Close">×</button>
          </div>
          {run && item ? (
            <div className="fo-cl">
              <div className="fo-cl-top"><span>{run.list.title}</span><span>{run.i + 1} / {run.list.items.length}</span></div>
              <div className="fo-cl-item"><b>{item.text}</b><span>{item.value}</span></div>
              <div className="fo-cl-bar" style={{ ["--p" as string]: `${(run.i / run.list.items.length) * 100}%` }} />
              <div className="row" style={{ gap: 8 }}>
                <button className="btn primary" onClick={() => waiter.current?.("ok")}>Checked</button>
                <button className="btn" onClick={() => waiter.current?.("skip")}>Skip</button>
                <button className="btn" onClick={() => { stopAll.current = true; waiter.current?.("stop"); }}>Stop</button>
              </div>
            </div>
          ) : (
            <div className="fo-lines" aria-live="polite">
              {lines.length === 0 && <p className="faint" style={{ margin: 0 }}>Tap the mic and say "before start checklist", "when do we start down?" or "fuel check".</p>}
              {lines.map((l, i) => <p key={i} className={`fo-line ${l.who === "fo" ? "fo-me" : "fo-you"}`}>{l.text}</p>)}
              {heard && <p className="fo-line fo-you live">{heard}…</p>}
            </div>
          )}
          {!run && (
            <div className="fo-quick">
              {all.filter((l) => l.phases.includes(L.phase)).slice(0, 1).map((l) => <button key={l.id} className="chip" onClick={() => void runChecklist(l)}>{l.title} checklist</button>)}
              <button className="chip" onClick={() => void handle("descent", false)}>Top of descent</button>
              <button className="chip" onClick={() => void handle("fuel", false)}>Fuel check</button>
              <button className="chip" onClick={() => void handle("weather", false)}>Weather</button>
            </div>
          )}
          {err && <p className="fo-err">{err}</p>}
          <label className="fo-hf"><input type="checkbox" className="switch" checked={!!foHandsFree} disabled={!canHandsFree()} onChange={(e) => settingsStore.set({ foHandsFree: e.target.checked })} /> Hands-free: listen for "Glidepath, …"</label>
        </div>
      )}
      <button className="fo-mic" onClick={() => void tap()} aria-label={state === "listening" ? "Listening" : "Talk to your First Officer"} data-no-press>
        <span className="fo-wave" aria-hidden="true" />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
    </div>
  );
}
