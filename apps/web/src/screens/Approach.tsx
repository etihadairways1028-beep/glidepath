/**
 * Approach guide: a synthetic ILS for any runway. Deviation scales, a side
 * view of the glidepath, a top view of the centreline, the numbers that
 * matter on final and optional spoken callouts.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ApproachGuide, Tone } from "@glidepath/flight-engine";
import { onFinal, saveSetup, useApproach, type LiveApproach } from "../data/approach";
import { useLive } from "../data/derive";
import { useSettings } from "../data/store";
import { hush, say as foSay } from "../data/firstOfficer";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Deviation display: magenta diamonds on ILS-style scales around a fixed aircraft symbol. */
export function DeviationScales({ g, compact }: { g: ApproachGuide; compact?: boolean }) {
  const S = compact ? 150 : 300, c = S / 2, dot = S * 0.16;
  // The diamonds show where the path is: above it, the diamond sits low (fly down); right of the centreline, it sits left (fly left).
  const vy = c + g.vDots * dot;
  const hx = c - g.hDots * dot;
  const off = (d: number) => Math.abs(d) >= 2.45;
  return (
    <svg className={`ap-dev${compact ? " small" : ""}`} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`${g.vText}. ${g.hText}.`}>
      <rect x="1" y="1" width={S - 2} height={S - 2} rx={S * 0.08} className="ap-dev-bg" />
      {/* Horizon cross */}
      <line x1={S * 0.12} x2={S * 0.88} y1={c} y2={c} className="ap-dev-axis" />
      <line y1={S * 0.12} y2={S * 0.88} x1={c} x2={c} className="ap-dev-axis" />
      {/* Vertical scale, right */}
      {[-2, -1, 1, 2].map((d) => <circle key={`v${d}`} cx={S * 0.9} cy={c + d * dot} r={S * 0.018} className="ap-dev-dot" />)}
      <line x1={S * 0.86} x2={S * 0.94} y1={c} y2={c} className="ap-dev-ref" />
      {/* Lateral scale, bottom */}
      {[-2, -1, 1, 2].map((d) => <circle key={`h${d}`} cy={S * 0.9} cx={c + d * dot} r={S * 0.018} className="ap-dev-dot" />)}
      <line y1={S * 0.86} y2={S * 0.94} x1={c} x2={c} className="ap-dev-ref" />
      {/* Diamonds: where the glidepath and centreline are */}
      <path className={`ap-dia${off(g.vDots) ? " pegged" : ""}`} style={{ transform: `translate(${S * 0.9}px, ${vy}px)` }} d={`M0 ${-S * 0.045} L${S * 0.03} 0 L0 ${S * 0.045} L${-S * 0.03} 0Z`} />
      <path className={`ap-dia${off(g.hDots) ? " pegged" : ""}`} style={{ transform: `translate(${hx}px, ${S * 0.9}px)` }} d={`M${-S * 0.045} 0 L0 ${S * 0.03} L${S * 0.045} 0 L0 ${-S * 0.03}Z`} />
      {/* Flight director style bars: the path relative to you */}
      <line className={`ap-bar t-${g.vTone}`} x1={S * 0.22} x2={S * 0.78} y1={vy} y2={vy} style={{ transition: "all .5s ease" }} />
      <line className={`ap-bar t-${g.hTone}`} y1={S * 0.22} y2={S * 0.78} x1={hx} x2={hx} style={{ transition: "all .5s ease" }} />
      {/* Fixed aircraft symbol */}
      <g className="ap-plane">
        <path d={`M${c - S * 0.17} ${c} H${c - S * 0.05} L${c} ${c + S * 0.04} L${c + S * 0.05} ${c} H${c + S * 0.17}`} />
        <rect x={c - S * 0.012} y={c - S * 0.012} width={S * 0.024} height={S * 0.024} />
      </g>
    </svg>
  );
}

/** Side view: the glidepath from the threshold out to 10 nm, with a one-dot band. */
function Profile({ g, gpa, tch }: { g: ApproachGuide; gpa: number; tch: number }) {
  const W = 640, H = 220, pad = 36, maxNm = Math.max(6, Math.min(12, Math.ceil(g.distNm + 1.5)));
  const ftAt = (nm: number) => tch + Math.tan((gpa * Math.PI) / 180) * nm * 6076.12;
  const maxFt = ftAt(maxNm) * 1.35;
  const x = (nm: number) => W - pad - (nm / maxNm) * (W - pad * 2);
  const y = (ft: number) => H - pad - (Math.max(0, ft) / maxFt) * (H - pad * 2);
  const band = (nm: number, k: number) => Math.tan(((gpa + k * 0.35) * Math.PI) / 180) * (nm * 6076.12 + tch / Math.tan((gpa * Math.PI) / 180));
  const pts = (k: number) => Array.from({ length: 13 }, (_, i) => (i / 12) * maxNm).map((n) => `${x(n)},${y(band(n, k))}`).join(" ");
  const ax = x(Math.max(0, Math.min(maxNm, g.distNm))), ay = y(g.hatFt);
  return (
    <svg className="ap-view" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Side view of the glidepath">
      <polygon className="ap-band" points={`${pts(1)} ${pts(-1).split(" ").reverse().join(" ")}`} />
      <line className="ap-ground" x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} />
      <line className="ap-path" x1={x(0)} y1={y(tch)} x2={x(maxNm)} y2={y(ftAt(maxNm))} />
      {Array.from({ length: maxNm }, (_, i) => i + 1).map((n) => (
        <g key={n}>
          <line className="ap-tick" x1={x(n)} x2={x(n)} y1={H - pad} y2={H - pad + 6} />
          <text className="ap-lbl" x={x(n)} y={H - pad + 20} textAnchor="middle">{n}</text>
          {n % 2 === 0 || maxNm <= 6 ? <text className="ap-lbl dim" x={x(n)} y={y(ftAt(n)) - 10} textAnchor="middle">{fmt(ftAt(n) / 10) + "0"}</text> : null}
        </g>
      ))}
      <rect className="ap-rwy" x={x(0) - 2} y={H - pad - 3} width={pad - 8} height={6} rx={2} />
      <text className="ap-lbl" x={x(0)} y={H - pad + 20} textAnchor="middle">THR</text>
      <line className={`ap-drop t-${g.vTone}`} x1={ax} x2={ax} y1={ay} y2={y(g.hatFt - g.vertFt)} />
      <circle className={`ap-ac t-${g.vTone}`} cx={ax} cy={ay} r={8} />
      <text className="ap-lbl axis" x={pad} y={16}>Height above threshold (ft) · distance (nm)</text>
    </svg>
  );
}

/** Top view: the extended centreline, a one-dot cone and where you are. */
function PlanView({ g }: { g: ApproachGuide }) {
  const W = 640, H = 160, pad = 36, maxNm = Math.max(6, Math.min(12, Math.ceil(g.distNm + 1.5)));
  const x = (nm: number) => W - pad - (nm / maxNm) * (W - pad * 2);
  const spanFt = Math.max(2000, Math.abs(g.latFt) * 1.4, Math.tan((2.5 * Math.PI) / 180) * maxNm * 6076.12);
  const y = (ft: number) => H / 2 + (ft / spanFt) * (H / 2 - 18);
  const cone = (nm: number, k: number) => Math.tan((k * 1.25 * Math.PI) / 180) * (nm * 6076.12 + 9000);
  const ax = x(Math.max(0, Math.min(maxNm, g.distNm))), ay = y(Math.max(-spanFt, Math.min(spanFt, g.latFt)));
  const trk = g.trackErrDeg ?? 0;
  return (
    <svg className="ap-view" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Top view of the centreline">
      <polygon className="ap-band" points={`${x(0)},${y(cone(0, 1))} ${x(maxNm)},${y(cone(maxNm, 1))} ${x(maxNm)},${y(cone(maxNm, -1))} ${x(0)},${y(cone(0, -1))}`} />
      <line className="ap-path" x1={x(0)} x2={x(maxNm)} y1={H / 2} y2={H / 2} strokeDasharray="10 8" />
      <rect className="ap-rwy" x={x(0)} y={H / 2 - 5} width={pad - 6} height={10} rx={2} />
      {Array.from({ length: maxNm }, (_, i) => i + 1).map((n) => <text key={n} className="ap-lbl dim" x={x(n)} y={H - 6} textAnchor="middle">{n}</text>)}
      <g style={{ transform: `translate(${ax}px, ${ay}px) rotate(${180 + trk}deg)`, transition: "transform .6s ease" }}>
        <path className={`ap-acp t-${g.hTone}`} d="M0 -11 L5 4 L0 1 L-5 4 Z" transform="rotate(90)" />
      </g>
      <text className="ap-lbl axis" x={pad} y={16}>Looking down: runway on the right</text>
    </svg>
  );
}

function Num({ k, v, unit, sub, tone }: { k: string; v: ReactNode; unit?: string; sub?: ReactNode; tone?: Tone }) {
  return <div className={`ap-num${tone ? ` t-${tone}` : ""}`}><em>{k}</em><b>{v}{unit ? <small>{unit}</small> : null}</b>{sub ? <span>{sub}</span> : null}</div>;
}

/**
 * Spoken approach callouts, on whichever screen is open: heights above the threshold with a
 * stable/unstable check, minimums, and big glidepath or centreline deviations. On with the
 * landing helper's Callouts switch, or whenever the First Officer is on.
 */
export function ApproachVoice() {
  const a = useApproach();
  useCallouts(a);
  return null;
}
function useCallouts(a: LiveApproach) {
  const fo = useSettings().firstOfficer;
  const last = useRef<{ key: string; t: number }>({ key: "", t: 0 });
  const heights = useRef<Set<number>>(new Set());
  const g = a.guide;
  useEffect(() => {
    const on = a.setup.voice || fo;
    if (!on || !g || typeof speechSynthesis === "undefined") return;
    if (!onFinal(g) && g.state !== "established") { if (g.distNm > 15) heights.current.clear(); return; }
    const say = (t: string) => { try { hush(); void foSay(t); } catch { /* no voice */ } };
    for (const h of [1000, 500, 100]) {
      if (g.hatFt <= h && g.hatFt > h - 150 && !heights.current.has(h)) {
        heights.current.add(h);
        say(h === 1000 ? `One thousand. ${g.unstable ? "Unstable." : "Stable."}` : h === 500 ? `Five hundred${g.unstable ? ". Unstable, go around." : "."}` : "One hundred.");
        return;
      }
    }
    if (a.toMinsFt !== null) {
      for (const [h, t] of [[100, "Approaching minimums."], [0, "Minimums."]] as const) {
        const k = -10000 - h;
        if (a.toMinsFt <= h && a.toMinsFt > h - 120 && !heights.current.has(k)) { heights.current.add(k); say(t); return; }
      }
    }
    const now = Date.now();
    const key = g.vDots < -1.3 ? "Glidepath. Too low." : g.vDots > 1.5 ? "High on glidepath." : Math.abs(g.hDots) > 1.5 ? (g.hDots > 0 ? "Right of centreline." : "Left of centreline.") : "";
    if (key && (key !== last.current.key || now - last.current.t > 8000)) { last.current = { key, t: now }; say(key); }
    if (!key) last.current.key = "";
  }, [g, a.setup.voice, fo, a.toMinsFt]);
}

/** Plain instruction from the deviations: what to do, not just where you are. */
function advice(g: ApproachGuide): { title: string; v: { word: string; dir: "up" | "down" | null; tone: Tone }; h: { word: string; dir: "left" | "right" | null; tone: Tone } } {
  const vOk = Math.abs(g.vDots) <= 0.3, hOk = Math.abs(g.hDots) <= 0.25;
  const v = vOk ? { word: "On glidepath", dir: null, tone: "good" as Tone }
    : g.vDots > 0 ? { word: Math.abs(g.vDots) > 1 ? "Descend faster" : "Descend a bit more", dir: "down" as const, tone: g.vTone }
    : { word: g.vTone === "warning" && g.hatFt < 1000 ? "Level off now" : Math.abs(g.vDots) > 1 ? "Descend slower" : "Ease the descent", dir: "up" as const, tone: g.vTone };
  const h = hOk ? { word: "On centreline", dir: null, tone: "good" as Tone }
    : g.latFt > 0 ? { word: Math.abs(g.hDots) > 1 ? "Turn left" : "Ease left", dir: "left" as const, tone: g.hTone }
    : { word: Math.abs(g.hDots) > 1 ? "Turn right" : "Ease right", dir: "right" as const, tone: g.hTone };
  const title = vOk && hOk ? "Perfect. Hold it there." : !vOk && !hOk ? `${v.word}, ${h.word.toLowerCase()}` : !vOk ? v.word : h.word;
  return { title, v, h };
}

/** A target: the centre is the perfect path, the dot is you. Up is high, right is right of the centreline. */
export function Bullseye({ g, size = 320 }: { g: ApproachGuide; size?: number }) {
  const S = size, c = S / 2, R = S * 0.44, ring = R / 2.5;
  const x = c + Math.max(-2.5, Math.min(2.5, g.hDots)) * ring;
  const y = c - Math.max(-2.5, Math.min(2.5, g.vDots)) * ring;
  const tone = g.vTone === "warning" || g.hTone === "warning" ? "warning" : g.vTone === "caution" || g.hTone === "caution" ? "caution" : "good";
  const lbl = (t: string, tx: number, ty: number) => <text className="be-lbl" x={tx} y={ty} textAnchor="middle" dominantBaseline="middle">{t}</text>;
  return (
    <svg className={`be t-${tone}`} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`${g.vText}. ${g.hText}.`}>
      <defs>
        <radialGradient id="beBg" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="rgba(60,255,143,.16)" /><stop offset=".45" stopColor="rgba(10,20,40,.0)" /><stop offset="1" stopColor="rgba(255,90,90,.12)" /></radialGradient>
      </defs>
      <circle cx={c} cy={c} r={R} className="be-face" fill="url(#beBg)" />
      <circle cx={c} cy={c} r={ring * 2} className="be-ring" />
      <circle cx={c} cy={c} r={ring} className="be-ring in" />
      <circle cx={c} cy={c} r={ring * 0.4} className="be-core" />
      <line x1={c - R} x2={c + R} y1={c} y2={c} className="be-axis" />
      <line y1={c - R} y2={c + R} x1={c} x2={c} className="be-axis" />
      {lbl("HIGH", c, c - R - S * 0.035)}{lbl("LOW", c, c + R + S * 0.035)}
      {lbl("L", c - R - S * 0.03, c)}{lbl("R", c + R + S * 0.03, c)}
      <line x1={c} y1={c} x2={x} y2={y} className="be-link" />
      <g className="be-me" style={{ transform: `translate(${x}px, ${y}px)` }}>
        <circle r={S * 0.06} className="be-halo" />
        <circle r={S * 0.032} className="be-dot" />
      </g>
    </svg>
  );
}

/** Your descent rate against the one that holds the path. */
function VsGauge({ vs, need }: { vs: number | null; need: number | null }) {
  if (vs === null || need === null) return null;
  const span = 1200, lo = need - span / 2;
  const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / span) * 100))}%`;
  const off = vs - need, ok = Math.abs(off) <= 150;
  return (
    <div className="vsg">
      <div className="vsg-k"><span>Descent rate</span><b className={ok ? "t-good" : Math.abs(off) > 400 ? "t-warning" : "t-caution"}>{fmt(Math.abs(vs))} <small>fpm</small></b><span className="vsg-need">need {fmt(Math.abs(need))}</span></div>
      <div className="vsg-bar">
        <span className="vsg-band" style={{ left: pos(need - 150), width: `${(300 / span) * 100}%` }} />
        <span className="vsg-mid" style={{ left: pos(need) }} />
        <span className={`vsg-me${ok ? " ok" : ""}`} style={{ left: pos(vs) }} />
      </div>
      <div className="vsg-ends"><span>Steeper</span><span>Shallower</span></div>
    </div>
  );
}

export function ApproachScreen() {
  const a = useApproach();
  const L = useLive();
  const g = a.guide;
  const [open, setOpen] = useState(false);
  const [classic, setClassic] = useState(() => { try { return localStorage.getItem("glidepath.apClassic") === "1"; } catch { return false; } });
  const setView = (v: boolean) => { setClassic(v); try { localStorage.setItem("glidepath.apClassic", v ? "1" : "0"); } catch { /* fine */ } };
  const airports = Array.from(new Set(a.ends.map((e) => e.airport)));
  const selAirport = a.setup.airport ?? a.end?.airport ?? airports[0] ?? "";
  const ad = g ? advice(g) : null;
  const arrow = (d: string | null) => d === "up" ? "↑" : d === "down" ? "↓" : d === "left" ? "←" : d === "right" ? "→" : "✓";
  const secs = g && a.gsKt ? Math.max(0, Math.round((g.distNm / a.gsKt) * 3600)) : null;

  return (
    <div className="stack approach">
      <div className="between wrap">
        <div>
          <h1 className="title">Landing helper</h1>
          {a.end && <p className="ap-sub">{a.end.airport} runway <b>{a.end.ident}</b> · {a.setup.gpaDeg.toFixed(1)}° glidepath{a.auto ? " · lined up automatically" : ""}</p>}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <div className="seg" aria-label="View">
            <button className={!classic ? "on" : ""} onClick={() => setView(false)}>Simple</button>
            <button className={classic ? "on" : ""} onClick={() => setView(true)}>ILS view</button>
          </div>
          <button className={`btn small${a.setup.voice ? " on" : ""}`} aria-pressed={a.setup.voice} onClick={() => { saveSetup({ voice: !a.setup.voice }); if (!a.setup.voice) { try { speechSynthesis.speak(new SpeechSynthesisUtterance("Callouts on")); } catch { /* no voice */ } } }}>{a.setup.voice ? "Callouts on" : "Callouts off"}</button>
          <button className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>Runway</button>
        </div>
      </div>

      {open && (
        <section className="glass ap-setup">
          <label className="pf-f"><span>Airport</span>
            <select value={selAirport} onChange={(e) => saveSetup({ airport: e.target.value || null, runway: null })}>
              <option value="">Auto</option>
              {airports.map((c) => <option key={c} value={c}>{c} · {a.ends.find((e) => e.airport === c)?.airportName}</option>)}
            </select>
          </label>
          <label className="pf-f"><span>Runway</span>
            <select value={a.setup.runway ?? ""} onChange={(e) => saveSetup({ airport: e.target.value ? selAirport : null, runway: e.target.value || null })}>
              <option value="">Auto (planned or lined up)</option>
              {a.ends.filter((e) => e.airport === selAirport).map((e) => <option key={e.ident} value={e.ident}>{e.ident}</option>)}
            </select>
          </label>
          <label className="pf-f"><span>Glidepath angle °</span>
            <input inputMode="decimal" defaultValue={a.setup.gpaDeg.toFixed(1)} onBlur={(e) => { const n = Number(e.target.value); if (n >= 2 && n <= 6) saveSetup({ gpaDeg: n }); }} />
            <small>From the chart, usually 3.0</small>
          </label>
          <label className="pf-f"><span>Crossing height ft</span>
            <input inputMode="numeric" defaultValue={String(a.setup.tchFt)} onBlur={(e) => { const n = Number(e.target.value); if (n >= 20 && n <= 100) saveSetup({ tchFt: n }); }} />
            <small>TCH on the chart, usually 50</small>
          </label>
          <label className="pf-f"><span>Minimums ft (DA / MDA)</span>
            <input inputMode="numeric" placeholder="e.g. 457" defaultValue={a.setup.minimumsFt === null ? "" : String(a.setup.minimumsFt)} onBlur={(e) => { const v = e.target.value.trim(); const n = Number(v); saveSetup({ minimumsFt: v && Number.isFinite(n) && n > -1500 && n < 15000 ? n : null }); }} />
            <small>From the chart, on the altimeter</small>
          </label>
          <label className="pf-f"><span>Threshold elevation ft</span>
            <input inputMode="numeric" placeholder={a.end ? String(a.end.elevFt) : ""} defaultValue={a.setup.thrElevFt === null ? "" : String(a.setup.thrElevFt)} onBlur={(e) => { const v = e.target.value.trim(); const n = Number(v); saveSetup({ thrElevFt: v && Number.isFinite(n) ? n : null }); }} />
            <small>Blank uses the airport elevation</small>
          </label>
        </section>
      )}

      {!L.frame ? (
        <section className="glass ap-empty"><h2 className="h2">Waiting for your flight</h2><p className="muted">Connect your Bridge and fly. From about 15 nm out, this shows whether you're high, low, left or right of the perfect path to your runway, on any device.</p></section>
      ) : !a.end || !g || !ad ? (
        <section className="glass ap-empty"><h2 className="h2">No runway yet</h2><p className="muted">Load a plan with an arrival runway, pick one under Runway, or line up with a runway within 20 nm.</p></section>
      ) : g.state === "landed" ? (
        <section className="glass ap-empty"><h2 className="h2">Landed on {a.end.ident}</h2><p className="muted">Nice one. Your landing review is in the Logbook.</p></section>
      ) : (
        <>
          {g.unstable && <div className="ap-unstable" role="alert"><b>Unstable</b> {g.unstable}. Below 1,000 ft, consider a go-around.</div>}
          {g.state !== "established" && g.state !== "intercept" && <p className="ap-state">{g.state === "behind" ? `You're past the threshold of ${a.end.ident}.` : `Not on final for ${a.end.ident} yet (${g.distNm.toFixed(1)} nm out). Guidance shows anyway.`}</p>}
          <section className={`glass ap-hero t-${ad.v.tone === "warning" || ad.h.tone === "warning" ? "warning" : ad.v.tone === "caution" || ad.h.tone === "caution" ? "caution" : "good"}`}>
            <div className="ap-hero-vis">{classic ? <DeviationScales g={g} /> : <Bullseye g={g} />}</div>
            <div className="ap-hero-r">
              <h2 className="ap-cmd" aria-live="polite">{ad.title}</h2>
              <div className="ap-pair">
                <div className={`ap-chip t-${ad.v.tone}`}><span className="ap-arr" aria-hidden>{arrow(ad.v.dir)}</span><div><b>{ad.v.word}</b><small>{Math.abs(g.vDots) <= 0.3 ? `${fmt(Math.abs(g.vertFt))} ft off` : `${fmt(Math.abs(g.vertFt))} ft ${g.vertFt > 0 ? "high" : "low"}`}</small></div></div>
                <div className={`ap-chip t-${ad.h.tone}`}><span className="ap-arr" aria-hidden>{arrow(ad.h.dir)}</span><div><b>{ad.h.word}</b><small>{Math.abs(g.hDots) <= 0.25 ? "lined up" : `${fmt(Math.abs(g.latFt))} ft ${g.latFt > 0 ? "right" : "left"} · track ${String(Math.round(g.correctTrackDeg) % 360).padStart(3, "0")}°`}{a.crabDeg !== null && Math.abs(a.crabDeg) >= 2 ? ` · crab ${Math.abs(a.crabDeg)}° ${a.crabDeg > 0 ? "right" : "left"}` : ""}</small></div></div>
              </div>
              <VsGauge vs={a.vsFpm} need={g.requiredVsFpm} />
              <div className="ap-big3">
                <div><em>To runway</em><b>{Math.max(0, g.distNm).toFixed(1)}<small>nm</small></b><span>{secs !== null ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} to go` : ""}</span></div>
                <div><em>Height</em><b>{fmt(g.hatFt)}<small>ft</small></b><span>path {fmt(g.hatFt - g.vertFt)} ft</span></div>
                <div><em>Wind</em><b>{a.windHead === null ? "—" : `${Math.abs(a.windHead)}`}<small>{a.windHead === null ? "" : a.windHead >= 0 ? "kt head" : "kt tail"}</small></b><span>{a.windCross === null ? "" : `${Math.abs(a.windCross)} kt cross${a.windCross > 0 ? " from right" : a.windCross < 0 ? " from left" : ""}`}</span></div>
              </div>
              {a.toMinsFt !== null && (
                <div className={`ap-mins${a.toMinsFt <= 0 ? " at" : a.toMinsFt <= 100 ? " near" : ""}`}>
                  <em>Minimums {fmt(a.setup.minimumsFt!)} ft</em>
                  <b>{a.toMinsFt <= 0 ? "MINIMUMS" : `${fmt(a.toMinsFt)} ft to go`}</b>
                  <span>{a.toMinsFt <= 0 ? "Runway in sight? Land. If not, go around." : a.toMinsFt <= 100 ? "Approaching minimums: look for the runway" : `Callouts at ${fmt(a.setup.minimumsFt! + 100)} and ${fmt(a.setup.minimumsFt!)} ft`}</span>
                </div>
              )}
              <ApproachRail g={g} />
            </div>
          </section>
          <details className="glass ap-more" open={typeof window !== "undefined" && window.innerWidth > 1100}>
            <summary>Side and top views</summary>
            <div className="ap-views"><Profile g={g} gpa={a.setup.gpaDeg} tch={a.setup.tchFt} /><PlanView g={g} /></div>
          </details>
        </>
      )}
      <p className="pf-legal">Built from the runway's position and your aircraft's true altitude, like a synthetic ILS. It doesn't read your aircraft's approach data, so check the glidepath angle and crossing height on the chart. For the sim only.</p>
    </div>
  );
}

/** Progress down final with the 1,000 and 500 ft gates. */
function ApproachRail({ g }: { g: ApproachGuide }) {
  const max = 10, d = Math.max(0, Math.min(max, g.distNm));
  const nmAt = (ft: number) => ft / (Math.tan((3 * Math.PI) / 180) * 6076.12);
  const pct = (nm: number) => `${Math.max(4, Math.min(96, 100 - (nm / max) * 100))}%`;
  return (
    <div className="ap-railw" aria-hidden>
      <div className="ap-rail">
        <span className="ap-rail-fill" style={{ width: pct(d) }} />
        <span className="ap-gate" style={{ left: pct(nmAt(1000)) }}><i>1000</i></span>
        <span className="ap-gate" style={{ left: pct(nmAt(500)) }}><i>500</i></span>
        <span className="ap-rail-me" style={{ left: pct(d) }}>✈</span>
        <span className="ap-rail-rwy" />
      </div>
      <div className="ap-rail-k"><span>10 nm</span><span>Runway</span></div>
    </div>
  );
}

/** A small guide shown on Home and the map while you're on final. Tap for the full landing helper. */
export function MiniApproach() {
  const a = useApproach();
  const g = a.guide;
  if (!g || !a.end || !onFinal(g)) return null;
  const ad = advice(g);
  return (
    <a className="glass ap-mini" href="#/approach" aria-label="Open the landing helper">
      <Bullseye g={g} size={120} />
      <div className="ap-mini-t">
        <span className="ap-mini-k">{a.end.airport} {a.end.ident} · {g.distNm.toFixed(1)} nm · {fmt(g.hatFt)} ft</span>
        <b className={`t-${ad.v.tone === "warning" || ad.h.tone === "warning" ? "warning" : ad.v.tone === "caution" || ad.h.tone === "caution" ? "caution" : "good"}`}>{ad.title}</b>
        {g.unstable && <span className="ap-mini-u">Unstable: {g.unstable.toLowerCase()}</span>}
      </div>
    </a>
  );
}
