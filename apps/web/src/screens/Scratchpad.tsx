/**
 * Scratchpad: the kneeboard. Copy your clearance and the ATIS the way pilots do (typed, or with
 * the Pencil on a printed template), and keep free notes. Starts from your flight plan where it
 * can; checks a frequency you wrote against what's tuned in the sim. Saved on this device.
 */
import { useEffect, useState } from "react";
import { InkPage } from "../components/Ink";
import { Chrono } from "../components/Chrono";
import { useLive } from "../data/derive";

type Tab = "clr" | "atis" | "notes";
interface Clr { c: string; r: string; a: string; f: string; t: string }
interface Atis { letter: string; time: string; rwy: string; wind: string; vis: string; cloud: string; temp: string; qnh: string; notes: string }
const EMPTY_CLR: Clr = { c: "", r: "", a: "", f: "", t: "" };
const EMPTY_ATIS: Atis = { letter: "", time: "", rwy: "", wind: "", vis: "", cloud: "", temp: "", qnh: "", notes: "" };
const load = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || "{}") }; } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

/** "121.8", "121,80", "1218" → 121.800; null when it isn't an airband frequency. */
export function parseFreq(s: string): number | null {
  const t = s.replace(",", ".").replace(/[^\d.]/g, "");
  let v = Number(t.includes(".") ? t : t.length >= 4 ? `${t.slice(0, 3)}.${t.slice(3)}` : t);
  if (!Number.isFinite(v)) return null;
  if (v >= 118 && v < 137) return Math.round(v * 1000) / 1000;
  return null;
}
const sameFreq = (a: number | null | undefined, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.003;

export function ScratchpadScreen() {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem("gp.scratch.tab") as Tab) || "clr");
  useEffect(() => { try { sessionStorage.setItem("gp.scratch.tab", tab); } catch { /* ignore */ } }, [tab]);
  return (
    <div className="stack">
      <div className="between wrap">
        <h1 className="title" style={{ margin: 0 }}>Scratchpad</h1>
        <div className="seg" role="tablist">
          {([["clr", "Clearance"], ["atis", "ATIS"], ["notes", "Notes"]] as const).map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{l}</button>)}
        </div>
      </div>
      {tab === "clr" ? <Clearance /> : tab === "atis" ? <AtisCopy /> : <Notes />}
    </div>
  );
}

function Clearance() {
  const L = useLive();
  const [v, setV] = useState<Clr>(() => load("gp.scratch.clr", EMPTY_CLR));
  const set = (k: keyof Clr, s: string) => { const n = { ...v, [k]: s }; setV(n); save("gp.scratch.clr", n); };
  const p = L.plan;
  const prefill = () => {
    if (!p) return;
    const firstFix = p.fixes.find((f) => f.proc !== "sid")?.ident ?? p.fixes[0]?.ident ?? "";
    const n: Clr = { ...v, c: v.c || p.destination.icao, r: v.r || [p.sid, firstFix && `then ${firstFix}`].filter(Boolean).join(" "), a: v.a || (p.cruiseAltitudeFt ? `expect FL${Math.round(p.cruiseAltitudeFt / 100)}` : "") };
    setV(n); save("gp.scratch.clr", n);
  };
  const f = parseFreq(v.f), r = L.frame?.radios;
  const tuned = f === null || !r ? null : sameFreq(r.com1ActiveMhz, f) ? "Tuned on COM1." : sameFreq(r.com1StandbyMhz, f) ? "Ready in COM1 standby." : sameFreq(r.com2ActiveMhz, f) ? "Tuned on COM2." : sameFreq(r.com2StandbyMhz, f) ? "Ready in COM2 standby." : "Not tuned in the sim yet.";
  const rows: Array<[keyof Clr, string, string, string]> = [
    ["c", "C", "Cleared to", "EGLL"], ["r", "R", "Route", "BPK7G departure, then flight plan route"], ["a", "A", "Altitude", "6000 ft, expect FL360 10 min after"], ["f", "F", "Departure frequency", "120.525"], ["t", "T", "Transponder (squawk)", "4721"],
  ];
  return (
    <>
      <section className="glass pad stack">
        <div className="between wrap"><span className="muted" style={{ fontSize: 13.5 }}>Type it as ATC reads it out, or write on the page below with the Pencil.</span>
          <div className="row" style={{ gap: 8 }}>{p && <button className="btn small" onClick={prefill}>Start from my flight plan</button>}<button className="btn small" disabled={!Object.values(v).some(Boolean)} onClick={() => { setV(EMPTY_CLR); save("gp.scratch.clr", EMPTY_CLR); }}>Clear</button></div>
        </div>
        <div className="craft">
          {rows.map(([k, letter, label, ph]) => (
            <label key={k} className="craft-row">
              <span className="craft-l" aria-hidden="true">{letter}</span>
              <span className="craft-f"><small>{label}</small><input className={`input${k === "f" || k === "t" ? " data" : ""}`} value={v[k]} placeholder={ph} inputMode={k === "f" ? "decimal" : k === "t" ? "numeric" : "text"} maxLength={k === "t" ? 4 : 80} onChange={(e) => set(k, k === "t" ? e.target.value.replace(/[^0-7]/g, "") : e.target.value)} /></span>
              {k === "f" && v.f && <span className={`craft-chk ${tuned?.startsWith("Not") ? "warn" : f ? "ok" : ""}`}>{f === null ? "That isn't a radio frequency." : !r ? "Connect to the sim to check it's tuned." : tuned}</span>}
              {k === "t" && v.t.length === 4 && /^(7500|7600|7700)$/.test(v.t) && <span className="craft-chk warn">{v.t} is an emergency code. Check what ATC said.</span>}
            </label>
          ))}
        </div>
      </section>
      <InkPage storeKey="scratch-clr" width={760} height={520} className="scratch-ink">
        <div className="scratch-paper">
          <div className="sp-title">CLEARANCE <span>{p ? `${p.origin.icao} → ${p.destination.icao}${p.callsign ? ` · ${p.callsign}` : ""}` : ""}</span></div>
          {["C  Cleared to", "R  Route", "A  Altitude", "F  Frequency", "T  Transponder"].map((x) => <div key={x} className="sp-row"><b>{x.slice(0, 1)}</b><span>{x.slice(3)}</span></div>)}
          <div className="sp-row free"><b /><span>Notes</span></div>
        </div>
      </InkPage>
    </>
  );
}

function AtisCopy() {
  const [v, setV] = useState<Atis>(() => load("gp.scratch.atis", EMPTY_ATIS));
  const set = (k: keyof Atis, s: string) => { const n = { ...v, [k]: s }; setV(n); save("gp.scratch.atis", n); };
  const F = ({ k, l, ph, w = 120, data = true }: { k: keyof Atis; l: string; ph: string; w?: number; data?: boolean }) => (
    <label className="field" style={{ margin: 0, width: w }}><span>{l}</span><input className={`input${data ? " data" : ""}`} value={v[k]} placeholder={ph} onChange={(e) => set(k, k === "letter" ? e.target.value.toUpperCase().slice(0, 1) : e.target.value)} /></label>
  );
  return (
    <>
      <section className="glass pad stack">
        <div className="between wrap"><span className="muted" style={{ fontSize: 13.5 }}>Copy the airport's weather broadcast. Tell ATC you have it: "information {v.letter || "…"}".</span>
          <button className="btn small" disabled={!Object.values(v).some(Boolean)} onClick={() => { setV(EMPTY_ATIS); save("gp.scratch.atis", EMPTY_ATIS); }}>Clear</button></div>
        <div className="row wrap" style={{ gap: 10, alignItems: "flex-end" }}>
          <label className="field atis-letter" style={{ margin: 0 }}><span>Information</span><input className="input data" value={v.letter} placeholder="K" maxLength={1} onChange={(e) => set("letter", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label>
          {F({ k: "time", l: "Time", ph: "1250Z", w: 100 })}{F({ k: "rwy", l: "Runway", ph: "27L", w: 90 })}{F({ k: "wind", l: "Wind", ph: "250/12", w: 110 })}{F({ k: "vis", l: "Visibility", ph: "10 km", w: 110 })}
          {F({ k: "cloud", l: "Cloud", ph: "BKN 2400", w: 130 })}{F({ k: "temp", l: "Temp / dew", ph: "12/08", w: 110 })}{F({ k: "qnh", l: "QNH", ph: "1013", w: 90 })}
          {F({ k: "notes", l: "Notes", ph: "Bird activity, low visibility procedures…", w: 320, data: false })}
        </div>
      </section>
      <InkPage storeKey="scratch-atis" width={760} height={360} className="scratch-ink">
        <div className="scratch-paper">
          <div className="sp-title">ATIS</div>
          <div className="sp-grid">{["Info", "Time", "Rwy", "Wind", "Vis", "Cloud", "T / Td", "QNH"].map((x) => <div key={x}><small>{x}</small></div>)}</div>
          <div className="sp-row free"><b /><span>Notes</span></div>
        </div>
      </InkPage>
    </>
  );
}

function Notes() {
  return (
    <div className="scratch-notes">
      <InkPage storeKey="scratch-notes" width={760} height={900} className="scratch-ink">
        <div className="scratch-paper lined"><div className="sp-title">NOTES</div></div>
      </InkPage>
      <Chrono compact />
    </div>
  );
}
