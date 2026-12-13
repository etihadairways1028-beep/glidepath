import { download, toGpx, toKml, trackFileName } from "../data/trackExport";
import { ShareCardButton } from "../components/ShareCard";
import { PilotCardButton } from "../components/PilotCard";
import { ReplayVideo } from "../components/ReplayVideo";
import { AllFlightsMap } from "../components/AllFlightsMap";
import { ReviewPending, ReviewScore } from "../components/FlightReview";
import { LandingHistory } from "../components/LandingHistory";
import { ApproachCoach } from "../components/ApproachCoach";
import { Replay, replayPoints } from "../components/Replay";
import { DebriefPanel, HandlingCard, TakeoffCard } from "../components/Debrief";
import { Career } from "../components/Career";
import { Badges } from "../components/Badges";
import { cloudFlights, deleteCloudFlight, useCloud } from "../data/cloud";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FlightEvent, FlightSummary, TelemetryFrame } from "@glidepath/protocol";
import { MapView } from "../components/MapView";
import { ProfileChart } from "../components/ProfileChart";
import { Grade, Icon, Kv, Notice, Section, Tile } from "../components/ui";
import { activeBridge } from "../data/bridge";
import { dur, EVENT_LABEL, fmt, fuel, timingsFor, zulu } from "../data/derive";
import { TimingsTable } from "../components/Timings";
import { AircraftHero } from "../components/Imagery";
import { framesToTrail, settingsStore, useApp, useSettings, type TrailPoint } from "../data/store";
import { LandingSummary } from "./Flight";
import { touchdownWords } from "@glidepath/flight-engine";
import { gradeOf } from "./Home";

const LOG_CACHE = "glidepath.logbookCache";
let memCache: FlightSummary[] | null = null;
function readLogCache(): FlightSummary[] | null {
  if (memCache) return memCache;
  try { const c = JSON.parse(localStorage.getItem(LOG_CACHE) ?? "null") as { f: FlightSummary[] } | null; memCache = c?.f ?? null; } catch { /* none */ }
  return memCache;
}
function writeLogCache(f: FlightSummary[]) {
  memCache = f;
  // Only the parts the list needs, so the saved copy stays small.
  const slim = f.map((x) => (x.plan ? { ...x, plan: { ...x.plan, fixes: [] } } : x));
  try { localStorage.setItem(LOG_CACHE, JSON.stringify({ at: Date.now(), f: slim })); } catch { /* storage full: fine */ }
}

/** Delete a flight everywhere it's kept: the recording on the PC, the account copy and this device. */
async function deleteEverywhere(flight: FlightSummary): Promise<void> {
  const b = activeBridge();
  if (b) await b.del(`/api/flights/${flight.id}`).catch((e: Error) => { if (!/not found/i.test(e.message)) throw e; });
  await deleteCloudFlight(flight.id).catch((e: Error) => { if (!b) throw e; });
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.includes(flight.id)) localStorage.removeItem(k); } } catch { /* storage off */ }
  try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k && k.includes(flight.id)) sessionStorage.removeItem(k); } } catch { /* storage off */ }
  const c = readLogCache(); if (c) writeLogCache(c.filter((x) => x.id !== flight.id));
}

/* ---- swipe to delete, with a few seconds to undo ---- */
const gone = new Set<string>();                 // swiped away (waiting or deleted)
let pending: { flight: FlightSummary; timer: ReturnType<typeof setTimeout> } | null = null;
let delError: string | null = null;
const delSubs = new Set<() => void>();
const delNotify = () => delSubs.forEach((f) => f());
function useDeletes() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); delSubs.add(f); return () => { delSubs.delete(f); }; }, []);
  return { gone, pending: pending?.flight ?? null, error: delError };
}
function commit(flight: FlightSummary) {
  if (pending?.flight.id === flight.id) pending = null;
  deleteEverywhere(flight).catch((e: Error) => { gone.delete(flight.id); delError = `Couldn't delete ${flight.departureIcao ?? "····"} → ${flight.arrivalIcao ?? "····"}: ${e.message}`; }).finally(delNotify);
  delNotify();
}
function swipeDelete(flight: FlightSummary) {
  if (pending) { clearTimeout(pending.timer); commit(pending.flight); }
  delError = null;
  gone.add(flight.id);
  pending = { flight, timer: setTimeout(() => commit(flight), 5000) };
  delNotify();
}
function undoDelete() {
  if (!pending) return;
  clearTimeout(pending.timer); gone.delete(pending.flight.id); pending = null; delNotify();
}
// Leaving the app with a deletion waiting: carry it out rather than lose it.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (pending) { clearTimeout(pending.timer); commit(pending.flight); } });

/**
 * A logbook row you can swipe left (finger or mouse): a short swipe shows Delete, a long one deletes.
 * Up-and-down movement is left to scrolling, and a swipe never opens the flight.
 */
function SwipeRow({ children, onDelete, enabled }: { children: React.ReactNode; onDelete: () => void; enabled: boolean }) {
  const BTN = 96;
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [drag, setDrag] = useState(false);
  const st = useRef<{ x0: number; y0: number; base: number; dir: "" | "h" | "v"; id: number } | null>(null);
  const swiped = useRef(false);
  const width = () => ref.current?.getBoundingClientRect().width ?? 400;
  const close = () => { setX(0); };
  const down = (e: React.PointerEvent) => {
    if (!enabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    st.current = { x0: e.clientX, y0: e.clientY, base: x, dir: "", id: e.pointerId };
    swiped.current = false;
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (!s.dir) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { s.dir = "h"; setDrag(true); try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* fine */ } }
      else if (Math.abs(dy) > 8) { st.current = null; return; }
      else return;
    }
    swiped.current = true;
    setX(Math.min(0, Math.max(-width(), s.base + dx)));
  };
  const up = () => {
    const s = st.current; st.current = null;
    if (!s || s.dir !== "h") return;
    setDrag(false);
    const w = width();
    if (x < -w * 0.5) { setX(-w); setTimeout(onDelete, 180); }      // long swipe: delete
    else if (x < -BTN / 2) setX(-BTN);                                 // short swipe: show Delete
    else close();
  };
  // A swipe (or tapping a row that's showing Delete) doesn't open the flight.
  const click = (e: React.MouseEvent) => { if (swiped.current || x !== 0) { e.preventDefault(); e.stopPropagation(); swiped.current = false; if (x !== 0 && x > -BTN - 1) close(); } };
  return (
    <div className="lbc-swipe" ref={ref}>
      <button className="lbc-del" type="button" aria-label="Delete this flight" tabIndex={x ? 0 : -1} style={{ width: Math.max(BTN, -x), visibility: x || drag ? "visible" : "hidden" }} onClick={onDelete}>
        <span style={{ width: 18, height: 18 }}>{Icon.trash()}</span>Delete
      </button>
      <div className={`lbc-slide${drag ? " drag" : ""}`} style={{ transform: `translate3d(${x}px,0,0)` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}>
        {children}
      </div>
    </div>
  );
}

export function useFlights(): { flights: FlightSummary[] | null; error: string | null; fromCloud: boolean } {
  const mode = useApp((s) => s.mode);
  const cloud = useCloud();
  const [fromCloud, setFromCloud] = useState(false);
  const current = useApp((s) => s.lastFlight ?? s.flight);
  // Show the copy saved on this device straight away, then refresh it from your PC in the background.
  const [flights, setFlights] = useState<FlightSummary[] | null>(() => (mode === "demo" ? null : readLogCache()));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (mode === "demo") { setFlights(current ? [current] : []); return; }
    const b = activeBridge();
    setFromCloud(false);
    if (!b) {
      const cached = readLogCache();
      if (cached) setFlights(cached);
      if (cloud.status === "ready" && cloud.active) void cloudFlights().then((f) => { if (f) { setFlights(f); setFromCloud(true); } });
      else if (!cached) setFlights(null);
      return;
    }
    let live = true;
    b.get<FlightSummary[]>("/api/flights?limit=500&lite=1")
      .then((f) => { if (!live) return; setFlights(f); setError(null); writeLogCache(f); })
      .catch(async (e: Error) => {
        if (!live) return;
        // Can't reach the PC: show what we have rather than nothing.
        const why = /failed to fetch|networkerror|load failed|can.t reach|isn.t connected|didn.t answer|went offline/i.test(e.message)
          ? "Can't reach Glidepath on your PC right now. Check it's running (the Glidepath icon by the clock). Showing your last saved flights."
          : e.message;
        let cached = readLogCache();
        if (!cached && cloud.status === "ready" && cloud.active) { cached = await cloudFlights().catch(() => null); if (cached) setFromCloud(true); }
        setFlights(cached ?? []);
        setError(why);
      });
    return () => { live = false; };
  }, [mode, current?.id, current?.status, cloud.status, cloud.active]);
  return { flights, error, fromCloud };
}

/** Before your first finished flight: what the logbook will hold, instead of rows of zeros. */
function LogbookWelcome({ demo }: { demo: boolean }) {
  return (
    <section className="glass strong lb-welcome">
      <svg className="lbw-art" viewBox="0 0 320 160" aria-hidden="true">
        <defs><linearGradient id="lbwl" x1="0" x2="1"><stop offset="0" stopColor="#64D2FF" /><stop offset="1" stopColor="#BF5AF2" /></linearGradient></defs>
        <circle cx="160" cy="250" r="190" fill="none" stroke="rgba(100,181,255,.18)" />
        <circle cx="160" cy="250" r="150" fill="none" stroke="rgba(100,181,255,.1)" />
        <path id="lbw-p" d="M40 130 C 100 20, 220 20, 280 130" fill="none" stroke="url(#lbwl)" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 7" className="lbw-path" />
        <circle cx="40" cy="130" r="6" fill="#64D2FF" /><circle cx="280" cy="130" r="6" fill="#BF5AF2" />
        <g className="lbw-plane"><path d="M15 0C15-1.3 13.4-2.2 11.5-2.2H3L-5.5-14h-3l4 11.8H-11L-14.5-7h-2l1.6 4.8V2.2L-16.5 7h2L-11 2.2h6.5l-4 11.8h3L3 2.2h8.5C13.4 2.2 15 1.3 15 0z" fill="#fff" /></g>
      </svg>
      <div className="lbw-text">
        <h2>Your logbook starts with your first flight</h2>
        <p className="muted">{demo ? "Demo flights don't go in your logbook. Fly for real and they'll appear here." : "Fly gate to gate with the Bridge running. Glidepath logs the flight by itself."}</p>
        <ul className="lbw-list">
          <li><span>1</span>Every flight with its route on the map and a replay video</li>
          <li><span>2</span>Your landings graded, with fpm, g and centreline</li>
          <li><span>3</span>Hours, distance, airports, badges and your career rank</li>
        </ul>
      </div>
    </section>
  );
}

const SIM_BADGE: Partial<Record<string, string>> = { msfs2020: "MSFS 2020", msfs2024: "MSFS 2024", xplane11: "X-Plane 11", xplane12: "X-Plane 12" };
const hhmm = (ms: number) => { const m = Math.max(0, Math.round(ms / 60000)); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
/** "You've flown 82 flights and travelled 74.7k nm. That's 3.5 trips around the world." */
function totalsLine(done: FlightSummary[]): string {
  const nm = done.reduce((a, f) => a + (f.distanceNm ?? 0), 0);
  const hrs = done.reduce((a, f) => a + Math.max(0, (f.onBlockAt ?? f.endedAt ?? f.startedAt) - (f.offBlockAt ?? f.startedAt)), 0) / 3600000;
  const nmTxt = nm >= 10000 ? `${(nm / 1000).toFixed(1)}k` : Math.round(nm).toLocaleString();
  const trips = nm / 21639;
  const world = trips >= 0.1 ? ` That's ${trips >= 10 ? Math.round(trips) : trips.toFixed(1)} ${trips >= 0.95 && trips < 1.05 ? "trip" : "trips"} around the world.` : "";
  return `You've flown ${done.length} ${done.length === 1 ? "flight" : "flights"} and travelled ${nmTxt} nautical miles in ${hrs >= 10 ? Math.round(hrs) : hrs.toFixed(1)} hours.${world}`;
}

export function Logbook() {
  const { flights, error, fromCloud } = useFlights();
  const cloud = useCloud();
  const mode = useApp((s) => s.mode);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "completed" | "incomplete">("all");
  const [sort, setSort] = useState<"new" | "long" | "best">("new");
  const [shown, setShown] = useState(60);
  const list = useMemo(() => {
    let l = (flights ?? []).filter((f) => f.status !== "active" || f.offBlockAt);
    if (status !== "all") l = l.filter((f) => f.status === status);
    const qq = q.trim().toUpperCase();
    if (qq) l = l.filter((f) => [f.departureIcao, f.arrivalIcao, f.callsign, f.aircraft?.icaoType, f.aircraft?.title, f.simulator.name].some((v) => v?.toUpperCase().includes(qq)));
    const block = (f: FlightSummary) => (f.onBlockAt ?? f.endedAt ?? 0) - (f.offBlockAt ?? f.startedAt);
    if (sort === "new") l.sort((a, b) => b.startedAt - a.startedAt);
    if (sort === "long") l.sort((a, b) => block(b) - block(a));
    if (sort === "best") l.sort((a, b) => (b.landings[0]?.score ?? -1) - (a.landings[0]?.score ?? -1));
    return l;
  }, [flights, q, status, sort]);

  const dels = useDeletes();
  const done = (flights ?? []).filter((f) => f.status === "completed" && !dels.gone.has(f.id));
  const rows = list.filter((f) => !dels.gone.has(f.id));
  const canDelete = mode !== "demo";
  return (
    <div className="stack">
      <div className="between wrap">
        <h1 className="title">Logbook</h1>
        <div className="row" style={{ gap: 8 }}>
          {flights && <PilotCardButton flights={flights} name={cloud.profile?.display_name ?? ""} />}
          <button className="btn small" disabled={!list.length} onClick={() => exportCsv(list)}><span style={{ width: 16, height: 16 }}>{Icon.download()}</span>Export CSV</button>
        </div>
      </div>
      {mode === "none" && !fromCloud && <Notice info>Your logbook lives on your Bridge, so it keeps every flight even when this device is off. <a href="#/settings">Connect your Bridge</a> or <a href="#/account">sign in</a> to see it.</Notice>}
      {fromCloud && <Notice info>Showing the flights saved to your account. Connect your Bridge for full replays and maps of each flight.</Notice>}
      {done.length > 0 && <AllFlightsMap flights={done} />}
      {error && <Notice>{error}</Notice>}
      {(mode !== "none" || fromCloud) && flights && done.length === 0 && <><LogbookWelcome demo={mode === "demo"} /><Badges flights={flights} /></>}
      {(mode !== "none" || fromCloud) && flights && done.length > 0 && <><Career flights={flights} /><LandingHistory flights={flights} /><Badges flights={flights} /></>}
      <section className="glass pad">
        <div className="lbc-head">
          <h2 className="h2">Your flights</h2>
          {done.length > 0 && <p>{totalsLine(done)}</p>}
        </div>
        <div className="row wrap" style={{ marginBottom: 10 }}>
          <input className="input" style={{ flex: "1 1 220px", maxWidth: 360 }} placeholder="Search airport, aircraft or callsign" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search flights" />
          <div className="seg" role="group" aria-label="Status">{(["all", "completed", "incomplete"] as const).map((s) => <button key={s} className={status === s ? "on" : ""} onClick={() => setStatus(s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}</div>
          <div className="seg" role="group" aria-label="Sort">{([["new", "Newest"], ["long", "Longest"], ["best", "Best landing"]] as const).map(([k, l]) => <button key={k} className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{l}</button>)}</div>
        </div>
        {flights === null && mode === "bridge" ? <div className="skeleton" style={{ height: 120 }} /> : rows.length === 0 ? (
          <div className="empty"><div className="h2">{q ? "No flights match" : "No flights yet"}</div><p className="muted">{q ? "Try another airport code or aircraft." : "Fly gate to gate and the flight is logged by itself."}</p></div>
        ) : (
          <>
          {canDelete && rows.length > 0 && <p className="faint lbc-hint">Swipe a flight left to delete it.</p>}
          <div className="lbc-list">
            {rows.slice(0, shown).map((f) => {
              const l = f.landings.at(-1);
              const blockMs = (f.onBlockAt ?? f.endedAt ?? f.startedAt) - (f.offBlockAt ?? f.startedAt);
              const when = new Date(f.offBlockAt ?? f.startedAt);
              const sim = SIM_BADGE[f.simulator.id] ?? null;
              return (
                <SwipeRow key={f.id} enabled={canDelete && f.status !== "active"} onDelete={() => swipeDelete(f)}>
                <a className="lbc" href={`#/logbook/${f.id}`} draggable={false}>
                  <span className="lbc-top">
                    <b className="lbc-cs">{f.callsign ?? `${f.departureIcao ?? "····"} → ${f.arrivalIcao ?? "····"}`}</b>
                    <span className="lbc-when">{when.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(when.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })} · {when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <span className="lbc-mid">
                    <span className="lbc-route data">{f.callsign ? <>{f.departureIcao ?? "····"} <span aria-hidden>→</span> {f.arrivalIcao ?? "····"}</> : `${fmt(f.distanceNm)} nm`}</span>
                    <span className="lbc-dur data">{hhmm(blockMs)}</span>
                    {f.status === "incomplete" ? <span className="lbc-st warn"><i />Incomplete</span> : l ? <span className={`lbc-st g-${l.grade.toLowerCase()}`}><i /><span className="lbc-sw">{touchdownWords(l.touchdownVsFpm ?? 0, l.profileId).word}</span></span> : <span className="lbc-st"><i />No landing</span>}
                    {l && l.touchdownVsFpm !== null && <span className="lbc-fpm data">{l.touchdownVsFpm > 0 ? "+" : "−"}{fmt(Math.abs(l.touchdownVsFpm))} fpm</span>}
                  </span>
                  <span className="lbc-bot">
                    <span className="lbc-ac">{[f.aircraft?.icaoType ?? f.aircraft?.title ?? "Aircraft", f.aircraft?.registration].filter(Boolean).join(" · ")}{f.callsign ? ` · ${fmt(f.distanceNm)} nm` : ""}</span>
                    {f.simulator.source === "replay" ? <span className="lbc-sim">Demo</span> : sim ? <span className="lbc-sim">{sim}</span> : null}
                    {l && <Grade grade={l.grade} score={l.score} />}
                  </span>
                </a>
                </SwipeRow>
              );
            })}
          </div>
          </>
        )}
        {rows.length > shown && <button className="btn" style={{ marginTop: 12, width: "100%" }} onClick={() => setShown((n) => n + 100)}>Show {Math.min(100, rows.length - shown)} more of {rows.length}</button>}
      </section>
      {dels.error && <Notice>{dels.error}</Notice>}
      {dels.pending && createPortal(
        // On the page body, so it floats at the bottom of the screen whatever the page is doing.
        <div className="glass lbc-undo" role="status">
          <span>Deleted {dels.pending.departureIcao ?? "····"} → {dels.pending.arrivalIcao ?? "····"}</span>
          <button className="btn small" onClick={undoDelete}>Undo</button>
        </div>, document.body)}
    </div>
  );
}

export function FlightDetail({ id, review }: { id: string; review?: boolean }) {
  const mode = useApp((s) => s.mode);
  const liveFlight = useApp((s) => s.lastFlight ?? s.flight);
  const liveTrail = useApp((s) => s.trail);
  const liveEvents = useApp((s) => s.events);
  const { fuelUnit } = useSettings();
  const [flight, setFlight] = useState<FlightSummary | null>(null);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [frames, setFrames] = useState<TelemetryFrame[] | null>(null);
  // True while the recorded frames are still on their way, so the score is worked out once, from everything.
  const [framesLoading, setFramesLoading] = useState(false);
  const [events, setEvents] = useState<FlightEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (mode === "demo" && liveFlight?.id === id) {
      setFlight(liveFlight); setTrail(liveTrail); setEvents(liveEvents);
      // The demo's recorded frames, up to where the demo has got to (for the approach coach).
      const until = liveFlight.onBlockAt ?? liveFlight.endedAt ?? liveFlight.wheelsDownAt;
      if (until) {
        setFramesLoading(true);
        void fetch("data/demo-flight.json").then((r) => r.json()).then((d: { frames: TelemetryFrame[] }) => setFrames(d.frames.filter((f) => f.t <= until + 60_000))).catch(() => undefined).finally(() => setFramesLoading(false));
      }
      return;
    }
    setError(null);
    const b = activeBridge();
    if (!b) {
      // Paired but still connecting: wait for the Bridge rather than showing an error.
      if (settingsStore.get().token && mode !== "demo") return;
      // Away from the PC: the account has the summary (debrief, timings, landing), not the track.
      void cloudFlights().then((all) => { const f = all?.find((x) => x.id === id); if (f) setFlight(f); else setError("This flight isn't on this device. Connect your Bridge or sign in to the account that flew it."); });
      return;
    }
    Promise.all([b.get<FlightSummary>(`/api/flights/${id}`), b.get<TelemetryFrame[]>(`/api/flights/${id}/frames`), b.get<FlightEvent[]>(`/api/flights/${id}/events`)])
      .then(([f, fr, ev]) => { setFlight(f); setFrames(fr); setTrail(framesToTrail(fr)); setEvents(ev); })
      .catch((e) => setError(e.message));
  }, [id, mode]);

  if (error) return <div className="stack"><a href="#/logbook" className="btn small" style={{ alignSelf: "flex-start" }}>Back</a><Notice>{error}</Notice></div>;
  if (!flight) return <div className="stack"><div className="skeleton" style={{ height: 320 }} /></div>;
  const block = (flight.onBlockAt ?? flight.endedAt ?? 0) - (flight.offBlockAt ?? flight.startedAt);
  const air = flight.wheelsDownAt && flight.wheelsUpAt ? flight.wheelsDownAt - flight.wheelsUpAt : null;
  const marks = events.filter((e) => ["TOP_OF_CLIMB", "TOP_OF_DESCENT", "TOUCHDOWN"].includes(e.type)).map((e) => ({ t: e.t, label: ({ TOP_OF_CLIMB: "TOC", TOP_OF_DESCENT: "TOD", TOUCHDOWN: "TD" } as Record<string, string>)[e.type]! }));
  const airports = [] as Array<{ code: string; lat: number; lon: number; role: "dep" | "arr" }>;
  if (trail.length && flight.departureIcao) airports.push({ code: flight.departureIcao, lat: trail[0]!.lat, lon: trail[0]!.lon, role: "dep" });
  if (trail.length && flight.arrivalIcao) airports.push({ code: flight.arrivalIcao, lat: trail.at(-1)!.lat, lon: trail.at(-1)!.lon, role: "arr" });

  return (
    <div className="stack">
      <a href="#/logbook" className="btn small" style={{ alignSelf: "flex-start" }}><span style={{ width: 16, height: 16 }}>{Icon.back()}</span>Logbook</a>
      {review && (framesLoading ? <ReviewPending /> : <ReviewScore flight={flight} frames={frames} />)}
      <div className="between wrap">
        <div>
          <h1 className="title data">{flight.departureIcao ?? "····"} → {flight.arrivalIcao ?? "····"}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{flight.departureName ?? ""}{flight.arrivalName ? ` to ${flight.arrivalName}` : ""}, {new Date(flight.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
        </div>
        <div className="row">
          {flight.simulator.source === "replay" && <span className="pill demo"><span className="dot" />Demo</span>}
          <span className="pill">{flight.status === "completed" ? "Completed" : flight.status === "incomplete" ? "Incomplete" : "In progress"}</span>
          <ShareCardButton flight={flight} track={trail} />
          {trail.length > 1 && <button className="btn small" title="A 3D track of this flight for Google Earth" onClick={() => download(trackFileName(flight, "kml"), toKml(flight, trail), "application/vnd.google-earth.kml+xml")}>Google Earth (.KML)</button>}
          {trail.length > 1 && <button className="btn small" title="This flight's track as GPX" onClick={() => download(trackFileName(flight, "gpx"), toGpx(flight, trail), "application/gpx+xml")}>.GPX</button>}
        </div>
      </div>
      <AircraftHero icaoType={flight.aircraft?.icaoType ?? flight.plan?.aircraftIcao} title={flight.aircraft?.title}>
          <p className="fh-type">{flight.aircraft?.icaoType ?? flight.plan?.aircraftIcao ?? "Aircraft"}</p>
          <p className="fh-meta">{[flight.plan?.callsign ?? flight.callsign, flight.aircraft?.registration, flight.aircraft?.title].filter(Boolean).join(", ")}</p>
          {flight.landings.at(-1) ? <p className="fh-meta" style={{ marginTop: 10 }}>Landed at <b style={{ color: "var(--ink)" }}>{fmt(Math.abs(flight.landings.at(-1)!.touchdownVsFpm ?? 0))} fpm</b>, graded {flight.landings.at(-1)!.grade}</p> : null}
      </AircraftHero>
      {!review && flight.status === "completed" && (framesLoading ? <ReviewPending /> : <ReviewScore flight={flight} frames={frames} />)}
      <DebriefPanel flight={flight} />
      <ApproachCoach frames={frames} landing={flight.landings.at(-1)} />
      {trail.length > 1 ? (
        <Replay points={replayPoints(frames, trail)} plan={flight.plan} airports={airports} events={events} />
      ) : (
        <section className="glass" style={{ height: 380, overflow: "hidden", position: "relative" }}>
          <MapView trail={trail} plan={flight.plan} airports={airports} interactive />
        </section>
      )}
      <div className="grid cols-4">
        <Tile k="Block time" v={dur(block)} />
        <Tile k="Air time" v={dur(air)} />
        <Tile k="Distance" v={fmt(flight.distanceNm)} unit="nm" />
        <Tile k="Max altitude" v={fmt(flight.maxAltitudeFt)} unit="ft" />
        <Tile k="Fuel used" v={flight.fuelStartKg !== null && flight.fuelEndKg !== null ? fuel(flight.fuelStartKg - flight.fuelEndKg, fuelUnit) : "—"} />
        <Tile k="Max ground speed" v={fmt(flight.maxGsKt)} unit="kt" />
        <Tile k="Aircraft" v={flight.aircraft?.icaoType ?? "—"} />
        <Tile k="Simulator" v={flight.simulator.name.replace("Microsoft Flight Simulator", "MSFS")} />
      </div>
      {trail.length > 2 && <Section title="Replay" right={<span className="faint" style={{ fontSize: 12.5 }}>Your route as flown, in 14 seconds</span>}><ReplayVideo flight={flight} track={trail} /></Section>}
      <Section title="Profile"><ProfileChart trail={trail} showSpeed marks={marks} height={200} /></Section>
      <Section title="Timings" right={<span className="faint" style={{ fontSize: 12.5 }}>{flight.plan ? "planned against actual" : "actual, from telemetry"}</span>}>
        <TimingsTable t={timingsFor(flight, events, null, { toGoNm: null, minutesToTod: null, now: flight.onBlockAt ?? flight.endedAt ?? flight.startedAt })} plan={flight.plan} live={false} />
      </Section>
      <div className="grid cols-2">
        <Section title="Gates and runways">
          <Kv k="Off block" v={`${zulu(flight.offBlockAt)}${flight.departureStand ? `, stand ${flight.departureStand}` : ""}`} />
          <Kv k="Wheels up" v={`${zulu(flight.wheelsUpAt)}${flight.departureRunway ? `, runway ${flight.departureRunway}` : ""}`} />
          <Kv k="Wheels down" v={`${zulu(flight.wheelsDownAt)}${flight.arrivalRunway ? `, runway ${flight.arrivalRunway}` : ""}`} />
          <Kv k="On block" v={`${zulu(flight.onBlockAt)}${flight.arrivalStand ? `, stand ${flight.arrivalStand}` : ""}`} />
          {flight.plan && <Kv k="Planned block" v={dur((flight.plan.blockTimeS ?? 0) * 1000)} />}
          <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>Times in UTC, recorded by the Bridge. Stands come from OpenStreetMap when one is mapped there.</p>
        </Section>
        {flight.takeoff && <TakeoffCard t={flight.takeoff} runway={flight.departureRunway} />}
        {flight.stats && <HandlingCard s={flight.stats} />}
        <Section title="Landing" right={flight.landings.length ? <Grade grade={flight.landings.at(-1)!.grade} /> : undefined}>
          {flight.landings.length ? <LandingSummary l={flight.landings.at(-1)!} /> : <p className="muted">No landing was recorded on this flight.</p>}
        </Section>
      </div>
      {flight.landings.at(-1) && (
        <Section title="How the landing was graded">
          <div className="scroll-x">
            <table className="t">
              <thead><tr><th>Factor</th><th>Value</th><th>Score</th><th>Weight</th><th>Notes</th></tr></thead>
              <tbody>
                {flight.landings.at(-1)!.components.map((c) => (
                  <tr key={c.id}><td>{c.label}</td><td className="n">{c.value === null ? "—" : `${fmt(c.value, c.id === "gLoad" ? 2 : 0)}${c.unit === "°" ? "°" : c.unit ? ` ${c.unit}` : ""}`}</td><td className="n">{c.score ?? "not used"}</td><td className="n">{c.weight}%</td><td className="muted">{c.note}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <Section title="Events">
        <div className="timeline">{events.filter((e) => e.type !== "SIM_RESUMED").map((e, i) => <div className="tl" key={i}><span className="t">{zulu(e.t)}</span><span className="d" /><span>{EVENT_LABEL[e.type] ?? e.type}</span></div>)}</div>
      </Section>
      {mode !== "demo" && <DeleteFlight flight={flight} />}
    </div>
  );
}

/** Delete a flight everywhere it's kept: the recording on the PC, the account copy and this device's cache. */
function DeleteFlight({ flight }: { flight: FlightSummary }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const live = flight.status === "active";
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      await deleteEverywhere(flight);
      location.hash = "#/logbook";
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="del-flight">
      {!ask ? (
        <button className="btn danger" disabled={live} onClick={() => setAsk(true)} title={live ? "Finish the flight first" : undefined}>
          <span style={{ width: 16, height: 16 }}>{Icon.trash()}</span>Delete flight
        </button>
      ) : (
        <div className="glass del-ask" role="alertdialog" aria-label="Delete this flight?">
          <b>Delete this flight?</b>
          <p className="muted">{flight.departureIcao ?? "····"} → {flight.arrivalIcao ?? "····"} will be removed from your logbook on every device: the recording on your PC, your account and this device. This can't be undone.</p>
          {err && <p className="err-text">{err}</p>}
          <div className="row" style={{ gap: 8 }}>
            <button className={`btn danger${busy ? " busy" : ""}`} disabled={busy} onClick={() => void go()}>Delete</button>
            <button className="btn" disabled={busy} onClick={() => setAsk(false)}>Keep it</button>
          </div>
        </div>
      )}
      {live && <p className="faint" style={{ fontSize: 12, marginTop: 6 }}>A flight in progress can be deleted once it's finished.</p>}
    </div>
  );
}

function exportCsv(list: FlightSummary[]) {
  const head = ["date_utc", "departure", "arrival", "aircraft", "callsign", "off_block_utc", "wheels_up_utc", "wheels_down_utc", "on_block_utc", "block_minutes", "distance_nm", "max_altitude_ft", "fuel_used_kg", "landing_fpm", "landing_g", "landing_grade", "landing_score", "simulator", "status"];
  const iso = (t: number | null) => (t ? new Date(t).toISOString() : "");
  const rows = list.map((f) => {
    const l = f.landings.at(-1);
    return [iso(f.startedAt).slice(0, 10), f.departureIcao, f.arrivalIcao, f.aircraft?.icaoType ?? f.aircraft?.title, f.callsign, iso(f.offBlockAt), iso(f.wheelsUpAt), iso(f.wheelsDownAt), iso(f.onBlockAt),
      f.offBlockAt && f.onBlockAt ? Math.round((f.onBlockAt - f.offBlockAt) / 60000) : "", Math.round(f.distanceNm), f.maxAltitudeFt, f.fuelStartKg !== null && f.fuelEndKg !== null ? f.fuelStartKg - f.fuelEndKg : "",
      l?.touchdownVsFpm, l?.peakG, l?.grade, l?.score, f.simulator.name, f.status];
  });
  const csv = [head, ...rows].map((r) => r.map((v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `glidepath-logbook-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export { gradeOf };
