/** Year in review: your year of flying as a story you can swipe through and share. */
import { useEffect, useMemo, useState } from "react";
import type { FlightSummary } from "@glidepath/protocol";
import { useFlights } from "./Logbook";
import { aroundWorld, yearStats, type YearStats } from "../data/yearReview";
import { loadAirportDb } from "../data/airports";
import { drawLand, fit, greatCircle, loadLand, roundRect, type ArtPt } from "../components/routeArt";
import { Notice } from "../components/ui";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const GRADE_COLOR: Record<string, string> = { "A+": "#64D2FF", A: "#30D158", B: "#34C7A0", C: "#FFD60A", D: "#FF9F0A", F: "#FF453A" };
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}`;

function CountUp({ to, decimals = 0 }: { to: number; decimals?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(to); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 1200); setV(to * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}</>;
}

export function YearReviewScreen() {
  const { flights, error } = useFlights();
  const years = useMemo(() => [...new Set((flights ?? []).filter((f) => f.status === "completed").map((f) => new Date(f.offBlockAt ?? f.startedAt).getFullYear()))].sort((a, b) => b - a), [flights]);
  const [year, setYear] = useState(new Date().getFullYear());
  const y = years.includes(year) ? year : (years[0] ?? year);
  const st = useMemo(() => yearStats(flights ?? [], y), [flights, y]);
  const done = useMemo(() => (flights ?? []).filter((f) => f.status === "completed" && new Date(f.offBlockAt ?? f.startedAt).getFullYear() === y), [flights, y]);

  if (error) return <div className="stack"><h1 className="title">Year in review</h1><Notice>{error}</Notice></div>;
  if (!flights) return <div className="stack"><h1 className="title">Year in review</h1><div className="skeleton" style={{ height: 300 }} /></div>;
  if (!st.flights) return (
    <div className="stack"><h1 className="title">Year in review</h1>
      <Notice info>No finished flights in {y} yet. Connect your Bridge or sign in to see your logbook, then fly a few and come back.</Notice></div>
  );
  const world = aroundWorld(st.nm);
  const slides: Array<{ k: string; big: React.ReactNode; small: string }> = [
    { k: "flights", big: <><CountUp to={st.flights} /> flights</>, small: `${st.hours.toLocaleString("en-US")} hours in the air, starting ${new Date(st.firstFlightAt!).toLocaleDateString(undefined, { day: "numeric", month: "long" })}.` },
    { k: "nm", big: <><CountUp to={st.nm} /> nm</>, small: world >= 0.1 ? `That's ${world >= 1 ? `${world.toFixed(1)} times` : `${Math.round(world * 100)}% of the way`} around the world.` : `Across ${st.airports} airports.` },
    ...(st.best ? [{ k: "best", big: <span style={{ color: GRADE_COLOR[st.best.grade ?? ""] }}>{st.best.fpm} fpm</span>, small: `Your best landing${st.best.grade ? `, graded ${st.best.grade}` : ""}, ${st.best.dep ?? "?"} to ${st.best.arr ?? "?"}. ${st.aPlus ? `${st.aPlus} A+ landings this year.` : ""}`.trim() }] : []),
    ...(st.longest ? [{ k: "long", big: <>{hm(st.longest.minutes)}</>, small: `Your longest flight: ${st.longest.dep ?? "?"} to ${st.longest.arr ?? "?"}, ${st.longest.nm.toLocaleString("en-US")} nm.` }] : []),
    ...(st.topAircraft ? [{ k: "ac", big: <>{st.topAircraft.name}</>, small: `Your aircraft of the year: ${st.topAircraft.flights} flight${st.topAircraft.flights === 1 ? "" : "s"}.` }] : []),
    ...(st.topAirport ? [{ k: "ap", big: <>{st.topAirport.icao}</>, small: `Your most visited airport (${st.topAirport.visits} times), out of ${st.airports}.` }] : []),
    ...(st.busiestMonth ? [{ k: "month", big: <>{MONTHS[st.busiestMonth.month]}</>, small: `Your busiest month: ${st.busiestMonth.flights} flights.${st.nightFlights ? ` And ${st.nightFlights} took off at night.` : ""}` }] : []),
  ];
  return (
    <div className="stack yr">
      <div className="between wrap">
        <h1 className="title" style={{ margin: 0 }}>Your {y} in Glidepath</h1>
        <div className="row" style={{ gap: 8 }}>
          {years.length > 1 && <select className="input" value={y} onChange={(e) => setYear(Number(e.target.value))}>{years.map((v) => <option key={v} value={v}>{v}</option>)}</select>}
          <ShareYear st={st} done={done} />
        </div>
      </div>
      <div className="yr-slides">
        {slides.map((s, i) => (
          <section key={s.k + y} className="glass strong yr-slide" style={{ animationDelay: `${i * 90}ms` }}>
            <div className="yr-big">{s.big}</div>
            <p className="yr-small">{s.small}</p>
          </section>
        ))}
      </div>
    </div>
  );
}

function ShareYear({ st, done }: { st: YearStats; done: FlightSummary[] }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const blob = await drawYear(st, done);
      const file = new File([blob], `glidepath-${st.year}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `My ${st.year} in Glidepath` });
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    } catch (e) { if ((e as Error).name !== "AbortError") setErr((e as Error).message); }
    setBusy(false);
  };
  return <><button className="btn primary" onClick={() => void go()} disabled={busy}>{busy ? "Making it…" : "Share my year"}</button>{err && <small className="muted">{err}</small>}</>;
}

/** A 1080×1920 story image: big year, the map of every route, and the headline numbers. */
export async function drawYear(st: YearStats, done: FlightSummary[]): Promise<Blob> {
  const W = 1080, H = 1920, FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, system-ui, sans-serif';
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d")!;
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#071226"); g.addColorStop(0.55, "#0B1A3A"); g.addColorStop(1, "#05080F");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * 0.75, 180, 10, W * 0.75, 180, 520); glow.addColorStop(0, "rgba(100,160,255,.35)"); glow.addColorStop(1, "rgba(100,160,255,0)");
  c.fillStyle = glow; c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(235,240,250,.6)"; c.font = `700 32px ${FONT}`; c.fillText("GLIDEPATH  ·  YEAR IN REVIEW", 80, 120);
  c.fillStyle = "#fff"; c.font = `900 230px ${FONT}`; c.fillText(String(st.year), 66, 340);
  // map
  const box = { x: 60, y: 400, w: W - 120, h: 640 };
  const db = await loadAirportDb();
  const where = (code: string | null | undefined, p?: { icao: string; lat: number; lon: number }): ArtPt | null => { if (p && p.icao === code) return { lat: p.lat, lon: p.lon }; const a = code ? db.get(code) : null; return a ? { lat: a.lat, lon: a.lon } : null; };
  const routes: ArtPt[][] = [];
  for (const f of done) { const a = where(f.departureIcao, f.plan?.origin), b = where(f.arrivalIcao, f.plan?.destination); if (a && b) routes.push(greatCircle(a, b, 48)); }
  c.save(); roundRect(c, box.x, box.y, box.w, box.h, 40); c.clip(); c.fillStyle = "#0D1628"; c.fillRect(box.x, box.y, box.w, box.h);
  const all = routes.flat();
  if (all.length >= 2) {
    const pr = fit(all, box, 0.18); drawLand(c, pr, box, await loadLand(), "#1C2A45", "rgba(255,255,255,.12)");
    c.lineCap = "round";
    for (const r of routes) {
      c.beginPath(); r.forEach((p, i) => { const [x, y] = pr.map(p.lon, p.lat); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.strokeStyle = "rgba(255,214,10,.9)"; c.lineWidth = 5; c.shadowColor = "rgba(255,214,10,.6)"; c.shadowBlur = 14; c.stroke(); c.shadowBlur = 0;
    }
  }
  c.restore();
  const rows: Array<[string, string]> = [
    ["Flights", st.flights.toLocaleString("en-US")], ["Hours", st.hours.toLocaleString("en-US")], ["Distance", `${st.nm.toLocaleString("en-US")} nm`], ["Airports", String(st.airports)],
    ["Best landing", st.best ? `${st.best.fpm} fpm${st.best.grade ? ` · ${st.best.grade}` : ""}` : "—"], ["Aircraft of the year", st.topAircraft?.name ?? "—"],
    ["Longest flight", st.longest ? `${st.longest.dep ?? "?"}–${st.longest.arr ?? "?"} · ${hm(st.longest.minutes)}` : "—"], ["Busiest month", st.busiestMonth ? MONTHS[st.busiestMonth.month]! : "—"],
  ];
  const cw = (W - 160 - 40) / 2;
  rows.forEach(([k, v], i) => {
    const x = 80 + (i % 2) * (cw + 40), y = 1130 + Math.floor(i / 2) * 170;
    c.save(); roundRect(c, x, y, cw, 140, 28); c.fillStyle = "rgba(255,255,255,.07)"; c.fill(); c.strokeStyle = "rgba(255,255,255,.16)"; c.lineWidth = 2; c.stroke(); c.restore();
    c.fillStyle = "rgba(235,240,250,.6)"; c.font = `700 24px ${FONT}`; c.fillText(k.toUpperCase(), x + 28, y + 48);
    let fs = 50; c.font = `800 ${fs}px ${FONT}`; while (c.measureText(v).width > cw - 56 && fs > 26) { fs -= 2; c.font = `800 ${fs}px ${FONT}`; }
    c.fillStyle = k === "Best landing" && st.best?.grade ? GRADE_COLOR[st.best.grade] ?? "#fff" : "#fff"; c.fillText(v, x + 28, y + 108);
  });
  c.fillStyle = "rgba(235,240,250,.55)"; c.font = `500 28px ${FONT}`; c.textAlign = "center";
  c.fillText("Flown in Microsoft Flight Simulator  ·  glidepath-ad9.pages.dev", W / 2, H - 60);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't make the picture."))), "image/png"));
}
