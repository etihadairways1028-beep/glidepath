/**
 * Your whole plan at a glance: departure runway and SID, every waypoint with
 * its airway, STAR and arrival runway, plus the numbers you brief. Also the
 * SimBrief import, so you never need Settings to load a plan.
 */
import { FlightSetup, type RunwayLine } from "./FlightSetup";
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FlightPlan, TelemetryFrame } from "@glidepath/protocol";
import { distanceNm, routeProgress } from "@glidepath/flight-engine";
import { MapView } from "./MapView";
import { DirectNote } from "./FlightPlanCard";
import { loadChoice } from "./Procedures";
import { fmt, fuel } from "../data/derive";
import { isThin, loadLatestPlan } from "../data/plan";
import { settingsStore, useApp, useSettings } from "../data/store";
import { Icon } from "./ui";

const fl = (ft: number | null | undefined) => (ft == null ? "—" : ft >= 10000 ? `FL${String(Math.round(ft / 100)).padStart(3, "0")}` : `${fmt(ft)} ft`);
const hm = (s: number | null | undefined) => (s == null ? "—" : `${Math.floor(s / 3600)}:${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`);
const z = (unix: number | null | undefined) => (unix == null ? "—" : `${new Date(unix * 1000).toISOString().slice(11, 16)}Z`);
const isTop = (id: string) => /^(TOC|TOD|T\/C|T\/D)$/i.test(id);

/** SimBrief import, inline. */
export function SimbriefImport({ compact }: { compact?: boolean }) {
  const s = useSettings();
  const mode = useApp((st) => st.mode);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const can = mode !== "demo";
  const go = async () => {
    setBusy(true); setMsg(null);
    try { const p = await loadLatestPlan(s.simbriefUser.trim()); setMsg({ ok: true, t: `Loaded ${p.origin.icao} to ${p.destination.icao}${p.callsign ? ` (${p.callsign})` : ""}.` }); }
    catch (e) { setMsg({ ok: false, t: (e as Error).message || "Couldn't load the plan." }); }
    finally { setBusy(false); }
  };
  return (
    <div className={`sb-imp${compact ? " compact" : ""}`}>
      <form className="sb-form" onSubmit={(e) => { e.preventDefault(); if (can && s.simbriefUser.trim() && !busy) void go(); }}>
        <input className="input" aria-label="SimBrief username or Pilot ID" value={s.simbriefUser} onChange={(e) => settingsStore.set({ simbriefUser: e.target.value })} placeholder="SimBrief username or Pilot ID" autoComplete="username" />
        <button className="btn primary" type="submit" disabled={!can || !s.simbriefUser.trim() || busy}>{busy ? "Loading…" : compact ? "Reload" : "Import from SimBrief"}</button>
      </form>
      {!can && <p className="faint sb-note">Stop the demo to load your own plan.</p>}
      {msg && <p className={`sb-note ${msg.ok ? "on-time" : "late"}`} role="status">{msg.t}</p>}
    </div>
  );
}

/** Every waypoint in order: origin and runway, SID, airways, STAR, destination and runway. */
export function RouteChips({ plan, nextIdx = null, onPick }: { plan: FlightPlan; nextIdx?: number | null; onPick?: (i: number) => void }) {
  const ch = loadChoice(plan.origin.icao, plan.destination.icao);
  const depRwy = ch.depRunway ?? plan.origin.runway, arrRwy = ch.arrRunway ?? plan.destination.runway;
  const sid = ch.sid === "" ? null : ch.sid ?? plan.sid ?? null, star = ch.star === "" ? null : ch.star ?? plan.star ?? null;
  const items = plan.fixes.map((f, i) => ({ f, i })).filter(({ f }) => !isTop(f.ident));
  const kind = (p: FlightPlan["fixes"][number]) => (p.proc === "sid" ? "sid" : p.proc === "star" ? "star" : "en");
  let sidShown = false, starShown = false;
  return (
    <ol className="rt-fixes" aria-label="Every waypoint">
      <li className="rt-fix ap"><b>{plan.origin.icao}{depRwy ? `/${depRwy}` : ""}</b></li>
      {items.map(({ f, i }) => {
        const k = kind(f);
        const head = k === "sid" && !sidShown ? (sidShown = true, <li key={`sid-${i}`} className="rt-proc sid">{sid ?? "SID"}</li>)
          : k === "star" && !starShown ? (starShown = true, <li key={`star-${i}`} className="rt-proc star">{star ?? "STAR"}</li>) : null;
        const cls = `rt-fix ${k}${nextIdx !== null && i < nextIdx ? " passed" : ""}${nextIdx === i ? " next" : ""}`;
        const inner = <>{k === "en" && f.via && f.via !== "DCT" && <span className="rt-via">{f.via}</span>}<b>{f.ident}</b></>;
        return [head, (
          <li key={`${f.ident}-${i}`} className={cls} title={f.altitudeFt != null ? `${f.ident}, planned ${fl(f.altitudeFt)}` : f.ident}>
            {onPick ? <button type="button" onClick={() => onPick(i)}>{inner}</button> : inner}
          </li>
        )];
      })}
      <li className="rt-fix ap"><b>{plan.destination.icao}{arrRwy ? `/${arrRwy}` : ""}</b></li>
    </ol>
  );
}

/** The flight plan panel on the live map. */
export function MapRoutePanel({ plan, nextFix, onPick, onClose, onFit, onLines, onFocus, onFitBox }: { plan: FlightPlan; nextFix: number | null; onPick: (i: number) => void; onClose: () => void; onFit: () => void; onLines?: (l: RunwayLine[]) => void; onFocus?: (lat: number, lon: number, zoom: number) => void; onFitBox?: (box: [number, number, number, number]) => void }) {
  const [tab, setTab] = useState<"setup" | "fixes">(() => { try { return (localStorage.getItem("glidepath.routeTab") as "setup" | "fixes") || "setup"; } catch { return "setup"; } });
  const pick = (t: "setup" | "fixes") => { setTab(t); try { localStorage.setItem("glidepath.routeTab", t); } catch { /* private */ } };
  const ch = loadChoice(plan.origin.icao, plan.destination.icao);
  const depRwy = ch.depRunway ?? plan.origin.runway, arrRwy = ch.arrRunway ?? plan.destination.runway;
  const sid = ch.sid === "" ? null : ch.sid ?? plan.sid ?? null, star = ch.star === "" ? null : ch.star ?? plan.star ?? null;
  const dist = plan.distanceNm ?? Math.round(distanceNm(plan.origin, plan.destination));
  const n = plan.fixes.filter((f) => !isTop(f.ident)).length;
  return (
    <div className="map-sheet glass strong map-route" role="dialog" aria-label="Flight plan">
      <div className="mr-h">
        <div>
          <span className="rt-k">Flight plan{plan.callsign ? ` · ${plan.callsign}` : ""}</span>
          <b className="mr-t">{plan.origin.icao} <span aria-hidden>→</span> {plan.destination.icao}</b>
        </div>
        <button className="btn small" aria-label="Close" onClick={onClose}><span style={{ width: 16, height: 16 }}>{Icon.close()}</span></button>
      </div>
      <div className="seg mr-tabs" role="tablist" aria-label="Flight plan view">
        <button role="tab" aria-selected={tab === "setup"} className={tab === "setup" ? "on" : ""} onClick={() => pick("setup")}><span className="t-long">Runways and procedures</span><span className="t-short">Procedures</span></button>
        <button role="tab" aria-selected={tab === "fixes"} className={tab === "fixes" ? "on" : ""} onClick={() => pick("fixes")}>Waypoints</button>
      </div>
      {tab === "setup" ? <FlightSetup plan={plan} onLines={onLines} onFocus={onFocus} onFit={onFitBox} onWaypoints={() => pick("fixes")} /> : (<>
      <div className="mr-ends">
          <span className="rt-tag rwy">RWY {depRwy ?? "—"}</span><span className="rt-tag sid">{sid ?? "No SID"}</span>
          <span className="mr-arrow" aria-hidden>→</span>
          <span className="rt-tag star">{star ?? "No STAR"}</span><span className="rt-tag rwy">RWY {arrRwy ?? "—"}</span>
        </div>
        <p className="mr-sub">{fmt(dist)} nm · {fl(plan.cruiseAltitudeFt)} · {n} waypoints · tap one to go there</p>
        <div className="mr-list"><RouteChips plan={plan} nextIdx={nextFix} onPick={onPick} /></div>
        <DirectNote />
      </>)}
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn small primary" onClick={onFit}>Show whole route</button>
        <a className="btn small" href="#/flight">Navlog</a>
        <a className="btn small" href="#/performance">Performance</a>
        <a className="btn small" href="#/approach">Landing helper</a>
      </div>
    </div>
  );
}

/**
 * The vertical profile: climb, cruise and descent along the route, with top of climb and top of
 * descent where your plan puts them (or estimated from the cruise level), and where you are now.
 */
/** Every use of the profile gets the once-a-second hold on iPad, and skips redrawing in between. */
export function RouteProfile({ plan, frame, live }: { plan: FlightPlan; frame: TelemetryFrame | null; live: boolean }) {
  return <RouteProfileMemo plan={plan} frame={useHeldFrame(frame)} live={live} />;
}
/** On iPad the profile follows the aircraft once a second rather than on every live update. */
function useHeldFrame(frame: TelemetryFrame | null): TelemetryFrame | null {
  const held = useRef<{ at: number; f: TelemetryFrame | null }>({ at: 0, f: null });
  const coarse = typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;
  if (!coarse || !frame || !held.current.f || Date.now() - held.current.at >= 1000) held.current = { at: Date.now(), f: frame };
  return held.current.f;
}
function RouteProfileView({ plan, frame, live }: { plan: FlightPlan; frame: TelemetryFrame | null; live: boolean }) {
  const pts = [{ lat: plan.origin.lat, lon: plan.origin.lon, ident: plan.origin.icao }, ...plan.fixes, { lat: plan.destination.lat, lon: plan.destination.lon, ident: plan.destination.icao }];
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + distanceNm(pts[i - 1]!, pts[i]!));
  const total = Math.max(1, cum.at(-1)!);
  const cruise = plan.cruiseAltitudeFt ?? Math.max(...plan.fixes.map((f) => f.altitudeFt ?? 0), 10000);
  const find = (re: RegExp) => { const i = plan.fixes.findIndex((f) => re.test(f.ident)); return i >= 0 ? cum[i + 1]! : null; };
  // From the plan when it has them; otherwise roughly 3.5 nm per 1,000 ft up and 3 nm per 1,000 ft down.
  let toc = find(/^(TOC|T\/C)$/i) ?? Math.min(total * 0.45, (cruise / 1000) * 3.5);
  let tod = find(/^(TOD|T\/D)$/i) ?? Math.max(total * 0.55, total - (cruise / 1000) * 3);
  const estimated = find(/^(TOC|T\/C)$/i) === null;
  if (tod <= toc) { const mid = (toc + tod) / 2; toc = mid; tod = mid; }
  const prog = live && frame ? routeProgress(pts, frame.position) : null;
  const at = prog ? Math.max(0, Math.min(total, total - prog.distanceRemainingNm)) : null;
  // A 3D view of the profile: the planned path is a ribbon standing over a ground plane that runs
  // back into the screen, with a curtain dropping to the ground, an altitude scale, a distance scale
  // and your aircraft with its shadow under it.
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(600);
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e!.contentRect.width); setBoxW((o) => (Math.abs(o - w) > 8 ? w : o)); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = 138, padL = 40, padR = 30, base = 104, hTop = 30, DX = 22, DY = 16;
  // Wider panels get a wider drawing (not a bigger one), so it fills the card at about 200 px tall.
  const W = boxW < 560 ? Math.max(380, Math.round(boxW * 1.2)) : Math.max(600, Math.round(boxW * (H / 200)));
  const span = W - padL - padR - DX;
  const altNow = frame?.position.altMslFt ?? null;
  const fmtFl = fl(cruise);
  const minTo = (nm: number) => (frame?.speed.gsKt && frame.speed.gsKt > 60 ? Math.round((nm / frame.speed.gsKt) * 60) : null);
  const toTod = at !== null && at < tod ? tod - at : null;
  const toToc = at !== null && at < toc ? toc - at : null;
  const hAt = (nm: number) => {
    if (nm <= toc) { const t = toc > 0 ? nm / toc : 1; return 1 - Math.pow(1 - t, 2.1); }
    if (nm < tod) return 1;
    const t = (nm - tod) / Math.max(1e-6, total - tod); return 1 - Math.pow(t, 1.15);
  };
  const P = (nm: number, h: number, z = 0): [number, number] => [padL + (nm / total) * span + z * DX, base - h * (base - hTop) - z * DY];
  const N = 90;
  const samples = Array.from({ length: N + 1 }, (_, i) => (i / N) * total);
  const front = samples.map((nm) => P(nm, hAt(nm)));
  const back = samples.map((nm) => P(nm, hAt(nm), 1));
  const poly = (pts: [number, number][]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const line = (pts: [number, number][]) => "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
  const [fx0, fy0] = P(0, 0), [fx1] = P(total, 0), [bx0, by0] = P(0, 0, 1), [bx1] = P(total, 0, 1);
  // distance scale: a round step that gives 3 to 6 ticks
  const step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s2) => total / s2 <= 6) ?? 2000;
  const dTicks = Array.from({ length: Math.floor(total / step) }, (_, i) => (i + 1) * step).filter((d) => d < total - step * 0.35);
  const gid = useId().replace(/:/g, "");
  const ticks = plan.fixes.map((f, i) => ({ nm: cum[i + 1]!, proc: f.proc ?? null, top: /^(TOC|TOD|T\/[CD])$/i.test(f.ident) })).filter((t) => !t.top);
  const pill = (cx: number, cy: number, label: string, cls: string) => {
    const w = label.length * 7.4 + 14;
    return <g className={`rp-pill ${cls}`}><rect x={cx - w / 2} y={cy - 9} width={w} height={18} rx={9} /><text x={cx} y={cy + 4} textAnchor="middle">{label}</text></g>;
  };
  const meNm = at ?? null;
  const meH = altNow !== null ? Math.max(0, Math.min(1.1, altNow / cruise)) : 0;
  return (
    <div className="rp rp3" ref={box}>
      <svg className="rp-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Climb to ${fmtFl} by ${Math.round(toc)} nm, start down ${Math.round(total - tod)} nm before ${plan.destination.icao}`}>
        <defs>
          <linearGradient id={`${gid}s`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#3CE0FF" /><stop offset={`${(toc / total) * 100}%`} stopColor="#7FB6FF" />
            <stop offset={`${(tod / total) * 100}%`} stopColor="#7FB6FF" /><stop offset="1" stopColor="#FFB340" />
          </linearGradient>
          <linearGradient id={`${gid}c`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#64A8FF" stopOpacity=".34" /><stop offset="1" stopColor="#64A8FF" stopOpacity="0" /></linearGradient>
          <linearGradient id={`${gid}r`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9CC8FF" stopOpacity=".55" /><stop offset="1" stopColor="#3C7BFF" stopOpacity=".18" /></linearGradient>
          <linearGradient id={`${gid}g`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="rp3-floor-a" /><stop offset="1" className="rp3-floor-b" /></linearGradient>
          <linearGradient id={`${gid}t`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".8" /></linearGradient>
          <clipPath id={`${gid}k`}><rect x="0" y="0" width={meNm !== null ? P(meNm, 0)[0] : 0} height={H} /></clipPath>
        </defs>
        {/* altitude scale */}
        {[0, 0.5, 1].map((h) => { const [x0, y0] = P(0, h); const [x1, y1] = P(total, h, 1); return (
          <g key={h} className="rp3-alt">
            <line x1={x0} x2={P(total, h)[0]} y1={y0} y2={y0} className="rp3-grid" />
            <line x1={P(total, h)[0]} x2={x1} y1={y0} y2={y1} className="rp3-grid" />
            <text x={padL - 6} y={y0 + 3.5} textAnchor="end">{h === 0 ? "0" : fl(cruise * h)}</text>
          </g>); })}
        {/* the ground plane, running back into the screen */}
        <polygon points={poly([[fx0, fy0], [fx1, fy0], [bx1, by0], [bx0, by0]])} fill={`url(#${gid}g)`} className="rp3-floor" />
        {dTicks.map((d) => { const [a0, a1] = P(d, 0), [b0, b1] = P(d, 0, 1); return <g key={d} className="rp3-dt"><line x1={a0} y1={a1} x2={b0} y2={b1} /><text x={a0} y={a1 + 11} textAnchor="middle">{d}</text></g>; })}
        {ticks.map((t, i) => { const [a0, a1] = P(t.nm, 0), [b0, b1] = P(t.nm, 0, 0.5); return <line key={i} x1={a0} y1={a1} x2={b0} y2={b1} className={`rp-tick rp3-fix${t.proc ? ` ${t.proc}` : ""}`} />; })}
        {/* the ribbon: its back edge, the curtain under it, the top surface and the glowing front edge */}
        <path d={line(back)} className="rp3-back" />
        <polygon points={poly([...front, [fx1, fy0], [fx0, fy0]])} fill={`url(#${gid}c)`} className="rp3-curtain" />
        <polygon points={poly([...front, ...back.slice().reverse()])} fill={`url(#${gid}r)`} className="rp3-ribbon" />
        <path d={line(front)} className="rp3-edge" stroke={`url(#${gid}s)`} />
        {meNm !== null && <path d={line(front)} className="rp3-flown" clipPath={`url(#${gid}k)`} />}
        {(() => {
          // TOC, the cruise level and TOD: the level tag only when it fits between them; TOD steps up a row if they'd touch.
          const gap = P(tod, 1)[0] - P(toc, 1)[0];
          const showFl = gap > fmtFl.length * 7.4 + 14 + 44;
          const lift = gap < 50 ? 20 : 0;
          return (<>
            {[["TOC", toc, "rp-c", 0], ["TOD", tod, "rp-d", lift]].map(([k, nm, c, up]) => { const [px, py] = P(nm as number, 1); const [gx, gy] = P(nm as number, 0); return (
              <g key={k as string} className={c as string}>
                <line x1={px} x2={gx} y1={py + 5} y2={gy} className="rp-drop" />
                <circle cx={px} cy={py} r={4} />
                {pill(px, py - 16 - (up as number), k as string, "k")}
              </g>); })}
            {showFl && pill((P(toc, 1)[0] + P(tod, 1)[0]) / 2, P(0, 1)[1] - 16, fmtFl, "fl")}
          </>);
        })()}
        <text x={fx0} y={base + 26} className="rp-ap">{plan.origin.icao}</text>
        <text x={fx1} y={base + 26} textAnchor="end" className="rp-ap">{plan.destination.icao}</text>
        {[[0, toc, "climb"], [toc, tod, "cruise"], [tod, total, "descent"]].map(([a, b, w]) => {
          const lo = Math.max(P(a as number, 0)[0], fx0 + 44), hi = Math.min(P(b as number, 0)[0], fx1 - 44);
          const full = `${Math.round((b as number) - (a as number))} nm ${w}`, short = `${Math.round((b as number) - (a as number))} nm`;
          const t = hi - lo > full.length * 6.6 + 8 ? full : hi - lo > short.length * 6.6 + 6 ? short : null;
          return t ? <text key={w as string} x={(lo + hi) / 2} y={base + 26} textAnchor="middle" className="rp-nm">{t}</text> : null;
        })}
        {meNm !== null && (() => {
          // Your aircraft at its real height, nose tilted with the climb or descent, its shadow on the ground.
          const onGround = !!frame?.position.onGround;
          const tilt = onGround ? 0 : Math.max(-24, Math.min(24, -(frame?.speed.vsFpm ?? 0) / 110));
          const lbl = altNow === null ? null : onGround ? "On ground" : altNow >= 18000 ? fl(altNow) : `${(Math.round(altNow / 100) * 100).toLocaleString()} ft`;
          const [mx, my] = P(meNm, Math.min(meH, 1.06));
          const [sx, sy] = P(meNm, 0, 0.35);
          const below = my < P(0, 1)[1] + 14;
          return (<>
            <ellipse cx={sx} cy={sy} rx={13 - Math.min(7, meH * 7)} ry={3.2} className="rp3-shadow" />
            {!onGround && <line x1={mx} x2={sx} y1={my + 6} y2={sy} className="rp3-plumb" />}
            <g className="rp-me" style={{ transform: `translate(${mx}px, ${Math.min(sy - 4, my)}px)` }}>
              <circle r={11} className="rp-halo" />
              <g className="rp-bob"><g transform={`rotate(${tilt})`}><line x1={-70} x2={-16} y1={0} y2={0} className="rp-trail" stroke={`url(#${gid}t)`} /></g><g transform={`rotate(${tilt}) scale(1.5)`}>
                <path className="rp-plane" d="M-13,-1.6 L7,-1.6 Q12.5,-1.6 13.5,0 Q12.5,1.6 7,1.6 L-11,1.6 Z M-11.5,-1.6 L-14.5,-7.5 L-11,-7.5 L-6.5,-1.6 Z M-2.5,0.6 L-7.5,5.6 L-4.5,5.6 L3,0.6 Z" />
              </g></g>
              {lbl && <g className="rp-alt" transform={`translate(${Math.max(0, padL + 10 + lbl.length * 3.6 + 8 - mx)}, ${below ? 22 : -20})`}><rect x={-(lbl.length * 3.6 + 8)} y={-9} width={lbl.length * 7.2 + 16} height={18} rx={9} /><text textAnchor="middle" y={4}>{lbl}</text></g>}
            </g>
          </>);
        })()}
      </svg>
      <div className="rp-facts">
        <span><i className="rp-sw c" />Top of climb <b>{Math.round(toc)} nm</b> after departure{toToc !== null ? <> · in <b>{Math.round(toToc)} nm</b>{minTo(toToc) !== null ? ` (${minTo(toToc)} min)` : ""}</> : ""}</span>
        <span><i className="rp-sw d" />Top of descent <b>{Math.round(total - tod)} nm</b> before {plan.destination.icao}{toTod !== null ? <> · in <b>{Math.round(toTod)} nm</b>{minTo(toTod) !== null ? ` (${minTo(toTod)} min)` : ""}</> : at !== null && at >= tod ? " · descending" : ""}</span>
        {estimated && <span className="faint">Estimated from the cruise level: this plan doesn't mark TOC and TOD.</span>}
      </div>
    </div>
  );
}

export function RouteOverview({ plan, frame, live }: { plan: FlightPlan; frame: TelemetryFrame | null; live: boolean }) {
  const { fuelUnit } = useSettings();
  const ch = loadChoice(plan.origin.icao, plan.destination.icao);
  const depRwy = ch.depRunway ?? plan.origin.runway;
  const arrRwy = ch.arrRunway ?? plan.destination.runway;
  const sid = ch.sid === "" ? null : ch.sid ?? plan.sid ?? null;
  const star = ch.star === "" ? null : ch.star ?? plan.star ?? null;
  const fixes = plan.fixes.filter((f) => !isTop(f.ident));
  const route = useMemo(() => [{ lat: plan.origin.lat, lon: plan.origin.lon }, ...plan.fixes, { lat: plan.destination.lat, lon: plan.destination.lon }], [plan]);
  const prog = live && frame && !frame.position.onGround ? routeProgress(route, frame.position) : null;
  const nextIdent = prog ? (prog.legIndex < plan.fixes.length ? plan.fixes[prog.legIndex]!.ident : null) : null;
  const passed = new Set(prog ? plan.fixes.slice(0, prog.legIndex).map((f) => f.ident + f.lat) : []);
  const sidFix = fixes.filter((f) => f.proc === "sid");
  const starFix = fixes.filter((f) => f.proc === "star");
  const enroute = fixes.filter((f) => f.proc !== "sid" && f.proc !== "star");
  const firstEn = enroute[0]?.ident, lastEn = enroute.at(-1)?.ident;
  const dist = plan.distanceNm ?? Math.round(distanceNm(plan.origin, plan.destination));
  const center = { lat: (plan.origin.lat + plan.destination.lat) / 2, lon: (plan.origin.lon + plan.destination.lon) / 2 };
  const zoom = Math.max(3, Math.min(8.5, 8.6 - Math.log2(Math.max(20, dist) / 25)));
  const live0 = frame && frame.attitude.headingTrueDeg !== null ? { lat: frame.position.lat, lon: frame.position.lon, hdg: frame.attitude.headingTrueDeg, alt: frame.position.altMslFt } : null;
  // The overview map is zoomed out to the whole route: on iPad its aircraft moves every few seconds,
  // not on every update, so this second map on Home isn't redrawing all the time.
  const held = useRef<{ at: number; v: typeof live0 }>({ at: 0, v: null });
  const coarse = typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;
  if (!coarse || !held.current.v || !live0 || Date.now() - held.current.at > 4000) held.current = { at: Date.now(), v: live0 };
  const aircraft = held.current.v;

  const chip = (f: FlightPlan["fixes"][number], i: number, kind: "sid" | "star" | "en") => {
    const k = f.ident + f.lat;
    return (
      <li key={`${k}-${i}`} className={`rt-fix ${kind}${passed.has(k) ? " passed" : ""}${nextIdent === f.ident ? " next" : ""}`} title={f.altitudeFt != null ? `${f.ident}, planned ${fl(f.altitudeFt)}` : f.ident}>
        {kind === "en" && f.via && f.via !== "DCT" && <span className="rt-via">{f.via}</span>}
        <b>{f.ident}</b>
      </li>
    );
  };

  return (
    <section className="glass rt">
      <div className="rt-h">
        <div>
          <span className="rt-k">{plan.source === "msfs" ? "Plan from the sim" : "SimBrief plan"}{plan.callsign ? ` · ${plan.callsign}` : ""}{plan.aircraftIcao ? ` · ${plan.aircraftIcao}` : ""}{plan.registration ? ` ${plan.registration}` : ""}</span>
          <h2 className="rt-title">{plan.origin.icao} <span aria-hidden>→</span> {plan.destination.icao}</h2>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <a className="btn small" href="#/performance">Performance</a>
          <a className="btn small" href="#/flight">Navlog</a>
          <a className="btn small" href="#/map">Map</a>
        </div>
      </div>

      <div className="rt-ends">
        <div className="rt-end">
          <span className="rt-k">Departure</span>
          <b className="rt-ap">{plan.origin.icao}</b>
          <span className="rt-name">{plan.origin.name}</span>
          <div className="rt-tags">
            <span className="rt-tag rwy">RWY {depRwy ?? "—"}</span>
            <span className="rt-tag sid">{sid ?? "No SID"}</span>
            {sid && firstEn && <span className="rt-tag dim">to {firstEn}</span>}
          </div>
        </div>
        <div className="rt-mid" aria-hidden>
          <span className="rt-mid-big">{fmt(dist)}<small>nm</small></span>
          <span className="rt-mid-v">{fl(plan.cruiseAltitudeFt)}{plan.airTimeS ? ` · ${hm(plan.airTimeS)} air` : ""}</span>
        </div>
        <div className="rt-end right">
          <span className="rt-k">Arrival</span>
          <b className="rt-ap">{plan.destination.icao}</b>
          <span className="rt-name">{plan.destination.name}</span>
          <div className="rt-tags">
            {star && lastEn && <span className="rt-tag dim">from {lastEn}</span>}
            <span className="rt-tag star">{star ?? "No STAR"}</span>
            <span className="rt-tag rwy">RWY {arrRwy ?? "—"}</span>
          </div>
        </div>
      </div>

      <RouteProfile plan={plan} frame={frame} live={live} />
      {isThin(plan) && <p className="rt-thin">{plan.source === "simbrief"
        ? "This SimBrief plan has no waypoints, so it's drawn as a straight line. If you filed the route as DCT, add a route in SimBrief, generate the plan again and press Reload."
        : "The sim only knows the departure and arrival (the route is in your aircraft's MCDU). Import the same plan from SimBrief below to see every waypoint."}</p>}
      <RouteChips plan={plan} nextIdx={prog ? prog.legIndex : null} />
      {live && <DirectNote />}

      <div className="rt-body">
        <div className="rt-map">
          <MapView trail={[]} plan={plan} aircraft={aircraft} follow={false} interactive={false} center={[center.lon, center.lat]} zoom={zoom} />
        </div>
        <dl className="rt-stats">
          <div><dt>Distance</dt><dd>{fmt(dist)} nm</dd></div>
          <div><dt>Cruise</dt><dd>{fl(plan.cruiseAltitudeFt)}</dd></div>
          <div><dt>Block</dt><dd>{hm(plan.blockTimeS)}</dd></div>
          <div><dt>Air time</dt><dd>{hm(plan.airTimeS)}</dd></div>
          <div><dt>Out / in</dt><dd>{z(plan.scheduledOut)} / {z(plan.scheduledIn)}</dd></div>
          <div><dt>Alternate</dt><dd>{plan.alternate ?? "—"}</dd></div>
          <div><dt>Block fuel</dt><dd>{fuel(plan.fuelRampKg, fuelUnit)}</dd></div>
          <div><dt>Trip burn</dt><dd>{fuel(plan.fuelBurnKg, fuelUnit)}</dd></div>
          {plan.towKg != null && <div><dt>Takeoff wt</dt><dd>{fuel(plan.towKg, fuelUnit)}</dd></div>}
          {plan.ldwKg != null && <div><dt>Landing wt</dt><dd>{fuel(plan.ldwKg, fuelUnit)}</dd></div>}
          {plan.costIndex != null && <div><dt>Cost index</dt><dd>{plan.costIndex}</dd></div>}
          {plan.paxCount != null && <div><dt>Passengers</dt><dd>{fmt(plan.paxCount)}</dd></div>}
        </dl>
      </div>
      <details className="rt-raw"><summary>ATC route</summary><p className="data">{plan.route || "No route string in this plan."}</p></details>
      {(plan.source === "simbrief" || isThin(plan)) && <SimbriefImport compact={!isThin(plan)} />}
    </section>
  );
}

/** Same plan if it has the same route (it can arrive as a new object with every update). */
const samePlan = (a: FlightPlan, b: FlightPlan) => a === b || (a.source === b.source && a.origin.icao === b.origin.icao && a.destination.icao === b.destination.icao && a.fixes.length === b.fixes.length && a.fixes.every((f, i) => f.ident === b.fixes[i]!.ident && f.lat === b.fixes[i]!.lat && (f as { altFt?: number }).altFt === (b.fixes[i] as { altFt?: number }).altFt) && JSON.stringify(a.destination) === JSON.stringify(b.destination) && JSON.stringify(a.origin) === JSON.stringify(b.origin));
const RouteProfileMemo = memo(RouteProfileView, (a, b) => samePlan(a.plan, b.plan) && a.live === b.live && a.frame === b.frame);
