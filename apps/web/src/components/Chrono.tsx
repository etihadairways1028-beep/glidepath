/**
 * Chronometer: a start/stop timer for holds and timed approaches (with an optional spoken
 * "one minute" from the First Officer), and the flight timer that runs from take-off.
 * Keeps running when you switch screens: the start time is kept, not a ticking counter.
 */
import { useEffect, useState } from "react";
import { useLive } from "../data/derive";
import { say } from "../data/firstOfficer";

interface ChronoState { startedAt: number | null; heldMs: number; laps: number[]; speak: boolean }
const KEY = "gp.chrono";
const read = (): ChronoState => { try { return { startedAt: null, heldMs: 0, laps: [], speak: false, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { startedAt: null, heldMs: 0, laps: [], speak: false }; } };
const write = (s: ChronoState) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };

export function fmtChrono(ms: number, tenths = true): string {
  const t = Math.max(0, ms), h = Math.floor(t / 3_600_000), m = Math.floor((t % 3_600_000) / 60_000), s = Math.floor((t % 60_000) / 1000), d = Math.floor((t % 1000) / 100);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${tenths ? `.${d}` : ""}`;
}
/** Which whole minutes were passed between two elapsed times (for the "one minute" call). */
export function minutesPassed(prevMs: number, nowMs: number): number[] {
  const out: number[] = [];
  for (let m = Math.floor(prevMs / 60_000) + 1; m * 60_000 <= nowMs; m++) out.push(m);
  return out;
}
const SPOKEN = ["", "One minute", "Two minutes", "Three minutes", "Four minutes", "Five minutes"];

export function Chrono({ compact = false }: { compact?: boolean }) {
  const [st, setSt] = useState<ChronoState>(read);
  const [now, setNow] = useState(Date.now());
  const L = useLive();
  const running = st.startedAt !== null;
  const elapsed = st.heldMs + (running ? now - st.startedAt! : 0);
  const set = (s: ChronoState) => { setSt(s); write(s); };

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), running ? 100 : 1000); return () => clearInterval(t); }, [running]);
  // Spoken minutes, once each, while running.
  const [lastSpoken, setLastSpoken] = useState(elapsed);
  useEffect(() => {
    if (!running) { setLastSpoken(elapsed); return; }
    const passed = minutesPassed(lastSpoken, elapsed);
    if (passed.length) { setLastSpoken(elapsed); const m = passed.at(-1)!; if (st.speak) void say(SPOKEN[m] ?? `${m} minutes`); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed, running]);

  const toggle = () => running ? set({ ...st, startedAt: null, heldMs: elapsed }) : set({ ...st, startedAt: Date.now() });
  const reset = () => set({ ...st, startedAt: null, heldMs: 0, laps: [] });
  const lap = () => running && set({ ...st, laps: [elapsed, ...st.laps].slice(0, 8) });

  // Only this flight: a take-off more than a day ago (an old or demo record) doesn't count.
  const up0 = L.flight?.wheelsUpAt ?? null, down = L.flight?.wheelsDownAt ?? null;
  const up = up0 && (down ?? now) - up0 >= 0 && (down ?? now) - up0 < 24 * 3_600_000 ? up0 : null;
  const flightMs = up ? (down ?? now) - up : null;

  return (
    <section className={`glass tl-card chrono${compact ? " compact" : ""}`}>
      <div className="between"><h2 className="h2" style={{ margin: 0 }}>Chronometer</h2>
        {!compact && <label className="row" style={{ gap: 8, fontSize: 13 }}><input className="switch" type="checkbox" checked={st.speak} onChange={(e) => set({ ...st, speak: e.target.checked })} /> Say each minute</label>}
      </div>
      <div className={`chrono-face data${running ? " run" : ""}`} aria-live="off">{fmtChrono(elapsed)}</div>
      <div className="row chrono-btns">
        <button className={`btn ${running ? "" : "primary"}`} onClick={toggle}>{running ? "Stop" : elapsed ? "Resume" : "Start"}</button>
        <button className="btn" onClick={lap} disabled={!running}>Lap</button>
        <button className="btn" onClick={reset} disabled={!elapsed}>Reset</button>
      </div>
      {st.laps.length > 0 && <ol className="chrono-laps data">{st.laps.map((l, i) => <li key={i}><span>Lap {st.laps.length - i}</span><span>{fmtChrono(l)}</span></li>)}</ol>}
      <div className="chrono-flight"><span className="k">Flight time{down ? " (landed)" : ""}</span><span className="v data">{flightMs !== null ? fmtChrono(flightMs, false) : "Starts at take-off"}</span></div>
    </section>
  );
}
