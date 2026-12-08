/**
 * Vertical profile under the live map: the planned climb, cruise and descent (dashed), the altitude
 * you actually flew (from your trail), the ground along the route (free terrain tiles), waypoints,
 * top of climb and descent, and your aircraft, with how far you are above or below the plan.
 * "Whole route" or "Ahead" (the next 120 nm), like a chart app's profile view.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { FlightPlan, TelemetryFrame } from "@glidepath/protocol";
import { distanceNm, routeProgress } from "@glidepath/flight-engine";
import type { TrailPoint } from "../data/store";
import { elevationsFt } from "../data/terrain";
import { fmt } from "../data/derive";
import { Icon } from "./ui";

const fl = (ft: number) => (ft >= 18000 ? `FL${String(Math.round(ft / 100)).padStart(3, "0")}` : `${fmt(Math.round(ft / 100) * 100)} ft`);

/** The plan along the route: distances, cruise level, top of climb and descent, and the planned height at any distance. */
export function planShape(plan: FlightPlan) {
  const pts = [{ lat: plan.origin.lat, lon: plan.origin.lon, ident: plan.origin.icao, altitudeFt: null as number | null }, ...plan.fixes.map((f) => ({ ...f, altitudeFt: f.altitudeFt ?? null })), { lat: plan.destination.lat, lon: plan.destination.lon, ident: plan.destination.icao, altitudeFt: null as number | null }];
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + distanceNm(pts[i - 1]!, pts[i]!));
  const total = Math.max(1, cum.at(-1)!);
  const cruise = plan.cruiseAltitudeFt ?? Math.max(...plan.fixes.map((f) => f.altitudeFt ?? 0), 10000);
  const find = (re: RegExp) => { const i = plan.fixes.findIndex((f) => re.test(f.ident)); return i >= 0 ? cum[i + 1]! : null; };
  let toc = find(/^(TOC|T\/C)$/i) ?? Math.min(total * 0.45, (cruise / 1000) * 3.5);
  let tod = find(/^(TOD|T\/D)$/i) ?? Math.max(total * 0.55, total - (cruise / 1000) * 3);
  if (tod <= toc) { const m = (toc + tod) / 2; toc = m; tod = m; }
  const altAt = (nm: number) => nm <= 0 || nm >= total ? 0 : nm < toc ? cruise * (1 - Math.pow(1 - nm / toc, 1.7)) : nm <= tod ? cruise : cruise * Math.pow((total - nm) / Math.max(1, total - tod), 1.15);
  return { pts, cum, total, cruise, toc, tod, altAt };
}

/** A point a given distance along the route. */
function along(pts: Array<{ lat: number; lon: number }>, cum: number[], nm: number) {
  let i = 1; while (i < cum.length - 1 && cum[i]! < nm) i++;
  const a = pts[i - 1]!, b = pts[i]!, seg = Math.max(1e-6, cum[i]! - cum[i - 1]!), k = Math.max(0, Math.min(1, (nm - cum[i - 1]!) / seg));
  return { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k };
}

export function VerticalProfile({ plan, frame, trail, onClose }: { plan: FlightPlan; frame: TelemetryFrame | null; trail: TrailPoint[]; onClose: () => void }) {
  const P = useMemo(() => planShape(plan), [plan]);
  const [mode, setMode] = useState<"all" | "ahead">(() => { try { return localStorage.getItem("glidepath.vpMode") === "ahead" ? "ahead" : "all"; } catch { return "all"; } });
  useEffect(() => { try { localStorage.setItem("glidepath.vpMode", mode); } catch { /* private */ } }, [mode]);

  // Ground along the route, sampled once per plan.
  const [ground, setGround] = useState<Array<{ nm: number; ft: number }>>([]);
  useEffect(() => {
    let off = false;
    const n = Math.min(260, Math.max(60, Math.round(P.total / 2)));
    const at = Array.from({ length: n + 1 }, (_, i) => (i / n) * P.total);
    elevationsFt(at.map((nm) => along(P.pts, P.cum, nm))).then((h) => { if (!off) setGround(at.map((nm, i) => ({ nm, ft: h[i] ?? 0 }))); }).catch(() => undefined);
    return () => { off = true; };
  }, [P]);

  // What you flew: your trail placed along the route (thinned to a few hundred points).
  const flown = useMemo(() => {
    if (trail.length < 2) return [];
    const step = Math.max(1, Math.ceil(trail.length / 360)), out: Array<{ nm: number; ft: number }> = [];
    for (let i = 0; i < trail.length; i += step) { const t = trail[i]!; const pr = routeProgress(P.pts, t); if (pr) out.push({ nm: Math.max(0, P.total - pr.distanceRemainingNm), ft: t.alt }); }
    return out;
  }, [trail.length, P]);

  const prog = frame ? routeProgress(P.pts, frame.position) : null;
  const at = prog ? Math.max(0, Math.min(P.total, P.total - prog.distanceRemainingNm)) : null;
  const altNow = frame?.position.altMslFt ?? null;

  // Size to the panel.
  const host = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(800);
  useEffect(() => { const el = host.current; if (!el) return; const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth))); ro.observe(el); setW(Math.max(280, el.clientWidth)); return () => ro.disconnect(); }, []);
  const H = W < 560 ? 132 : 150, padL = 50, padR = 14, top = 10, base = H - 24;

  const ahead = mode === "ahead" && at !== null;
  const x0 = ahead ? Math.max(0, at - 15) : 0, x1 = ahead ? Math.min(P.total, at + 120) : P.total;
  const inWin = (nm: number) => nm >= x0 - 1 && nm <= x1 + 1;
  const peak = Math.max(P.cruise, ...flown.filter((f) => inWin(f.nm)).map((f) => f.ft), ...ground.filter((g) => inWin(g.nm)).map((g) => g.ft), altNow ?? 0, 3000);
  const step = [1000, 2000, 5000, 10000, 20000].find((s) => peak / s <= 4.5) ?? 20000;
  const yMax = Math.ceil((peak * 1.08) / step) * step;
  const x = (nm: number) => padL + ((nm - x0) / Math.max(1, x1 - x0)) * (W - padL - padR);
  const y = (ft: number) => base - (Math.max(0, ft) / yMax) * (base - top);

  const plannedPath = useMemo(() => {
    const n = 140, seg: string[] = [];
    for (let i = 0; i <= n; i++) { const nm = x0 + ((x1 - x0) * i) / n; seg.push(`${i ? "L" : "M"}${x(nm).toFixed(1)},${y(P.altAt(nm)).toFixed(1)}`); }
    return seg.join("");
  }, [P, x0, x1, W, yMax]);
  const groundPath = ground.length ? `M${x(x0)},${base} ` + ground.filter((g) => inWin(g.nm)).map((g) => `L${x(g.nm).toFixed(1)},${y(g.ft).toFixed(1)}`).join("") + ` L${x(x1)},${base} Z` : "";
  const flownPath = flown.filter((f) => inWin(f.nm)).map((f, i) => `${i ? "L" : "M"}${x(f.nm).toFixed(1)},${y(f.ft).toFixed(1)}`).join("");

  // Waypoint names along the bottom, skipping ones that would overlap.
  const labels: Array<{ nm: number; id: string }> = [];
  let lastX = -1e9;
  P.pts.forEach((p, i) => {
    const nm = P.cum[i]!; if (!inWin(nm) || /^(TOC|TOD|T\/[CD])$/i.test(p.ident)) return;
    const px = x(nm); if (px - lastX < Math.max(44, p.ident.length * 7.5)) return;
    lastX = px; labels.push({ nm, id: p.ident });
  });
  const grid: number[] = []; for (let v = step; v < yMax; v += step) grid.push(v);

  // How you're doing against the plan, and what's next vertically.
  const dev = at !== null && altNow !== null && !frame?.position.onGround ? altNow - P.altAt(at) : null;
  const gs = frame?.speed.gsKt ?? 0;
  const mins = (nm: number) => (gs > 60 ? Math.round((nm / gs) * 60) : null);
  const toTod = at !== null && at < P.tod ? P.tod - at : null, toToc = at !== null && at < P.toc ? P.toc - at : null;
  const minClear = at !== null && altNow !== null && ground.length ? Math.min(...ground.filter((g) => g.nm >= at && g.nm <= at + 30).map((g) => altNow - g.ft)) : null;

  return (
    <section className="vp glass strong" aria-label="Vertical profile">
      <div className="vp-head">
        <span className="vp-title">Vertical profile</span>
        <span className="vp-facts">
          {dev !== null && <span className={Math.abs(dev) < 400 ? "ok" : "warn"}>{Math.abs(dev) < 400 ? "On profile" : `${fmt(Math.round(Math.abs(dev) / 100) * 100)} ft ${dev > 0 ? "above" : "below"} plan`}</span>}
          {toToc !== null && <span>T/C in <b>{Math.round(toToc)} nm</b>{mins(toToc) !== null ? ` · ${mins(toToc)} min` : ""}</span>}
          {toToc === null && toTod !== null && <span>T/D in <b>{Math.round(toTod)} nm</b>{mins(toTod) !== null ? ` · ${mins(toTod)} min` : ""}</span>}
          {minClear !== null && Number.isFinite(minClear) && !frame?.position.onGround && <span className={minClear < 1500 ? "warn" : ""}>Terrain next 30 nm: <b>{fmt(Math.max(0, Math.round(minClear / 100) * 100))} ft</b> clear</span>}
        </span>
        <span className="vp-seg" role="group" aria-label="Profile range">
          <button className={mode === "all" ? "on" : ""} aria-pressed={mode === "all"} onClick={() => setMode("all")}>Whole route</button>
          <button className={mode === "ahead" ? "on" : ""} aria-pressed={mode === "ahead"} disabled={at === null} onClick={() => setMode("ahead")}>Ahead</button>
        </span>
        <button className="btn small round" aria-label="Close the vertical profile" onClick={onClose}><span style={{ width: 14, height: 14 }}>{Icon.close()}</span></button>
      </div>
      <div ref={host} className="vp-chart">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Planned cruise ${fl(P.cruise)}; top of climb ${Math.round(P.toc)} nm after departure, top of descent ${Math.round(P.total - P.tod)} nm before ${plan.destination.icao}`}>
          <defs>
            <linearGradient id="vp-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9C7A52" stopOpacity=".85" /><stop offset="1" stopColor="#5B4632" stopOpacity=".9" /></linearGradient>
            <linearGradient id="vp-f" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#3CE0FF" /><stop offset="1" stopColor="#64A8FF" /></linearGradient>
            <clipPath id="vp-clip"><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath>
          </defs>
          {grid.map((v) => (
            <g key={v} className="vp-grid"><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} /><text x={padL - 6} y={y(v) + 4} textAnchor="end">{v >= 18000 ? `FL${v / 100}` : `${v / 1000}k`}</text></g>
          ))}
          <g clipPath="url(#vp-clip)">
            {groundPath && <path d={groundPath} fill="url(#vp-g)" className="vp-ground" />}
            <path d={plannedPath} className="vp-plan" />
            {flownPath && <path d={flownPath} className="vp-flown" stroke="url(#vp-f)" />}
            {[["T/C", P.toc], ["T/D", P.tod]].map(([k, nm]) => inWin(nm as number) && (
              <g key={k as string} className="vp-mark"><line x1={x(nm as number)} x2={x(nm as number)} y1={y(P.cruise)} y2={base} /><circle cx={x(nm as number)} cy={y(P.cruise)} r={3.5} /><text x={x(nm as number)} y={y(P.cruise) - 7} textAnchor="middle">{k as string}</text></g>
            ))}
            {at !== null && inWin(at) && (
              <g className="vp-me" transform={`translate(${x(at)},${y(altNow ?? 0)})`}>
                <line x1={0} x2={0} y1={0} y2={base - y(altNow ?? 0)} className="vp-drop" />
                <path d="M-7,-5 L8,0 L-7,5 L-4,0 Z" transform={`rotate(${Math.max(-25, Math.min(25, -((frame?.speed.vsFpm ?? 0) / 100)))})`} />
                {altNow !== null && <text x={10} y={-8}>{frame?.position.onGround ? "On ground" : fl(altNow)}</text>}
              </g>
            )}
          </g>
          <line x1={padL} x2={W - padR} y1={base} y2={base} className="vp-base" />
          {labels.map((l) => <text key={`${l.id}-${l.nm}`} x={x(l.nm)} y={H - 7} textAnchor="middle" className="vp-fix">{l.id}</text>)}
        </svg>
      </div>
    </section>
  );
}
