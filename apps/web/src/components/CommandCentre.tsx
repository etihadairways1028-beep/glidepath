import { useLook } from "./Look";
import { useEffect, useMemo, useState } from "react";
import { MapView } from "./MapView";
import { SimbriefImport } from "./RouteOverview";
import { Icon } from "./ui";
import { useLive, fmt } from "../data/derive";
import { useApp } from "../data/store";
import { getMetar, usePoll } from "../data/external";
import { useFlights } from "../screens/Logbook";
import { familyFor, lists, load as loadChecks, type Family } from "../data/checklists";

/**
 * The Command Centre: the whole flight on one screen for desktop and iPad.
 * Live flight on the left, the map in the middle, the EFB on the right.
 * Every value comes from the sim, the SimBrief OFP, the live METAR or your logbook;
 * anything missing says so instead of showing a made-up number.
 */
const PHASE: Record<string, string> = { PREFLIGHT: "Preflight", PUSHBACK: "Pushback", BOARDING: "Boarding", PARKED: "Parked", TAXI_OUT: "Taxi out", TAKEOFF: "Takeoff", CLIMB: "Climb", CRUISE: "Cruise", DESCENT: "Descent", APPROACH: "Approach", LANDING: "Landing", TAXI_IN: "Taxi in", COMPLETED: "Arrived" };
const short = (n: string | null | undefined) => (n ? n.replace(/ (International )?Airport$/i, "").replace(/^London /, "London ") : null);
const tonnes = (kg: number | null | undefined) => (kg == null ? "—" : `${(kg / 1000).toFixed(1)} t`);
const zulu = (ms: number | null | undefined) => (ms ? `${new Date(ms).toISOString().slice(11, 16)}Z` : "—");

const I = {
  plane: Icon.flight(),
  alt: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 20 7-12 4 6 3-4 4 10z" /></svg>,
  gauge: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 18a9 9 0 1 1 16 0" /><path d="m12 13 4-4" /><circle cx="12" cy="13" r="1.4" fill="currentColor" /></svg>,
  fuel: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16" /><path d="M3 21h13M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3" /><path d="M7 7h5v4H7z" /></svg>,
  info: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>,
  chev: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>,
  map: Icon.map(),
  expand: Icon.expand(),
  book: Icon.book(),
  sun: <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="9" fill="#FFC43D" /><g stroke="#FFC43D" strokeWidth="3" strokeLinecap="round">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <line key={a} x1="24" y1="6" x2="24" y2="10" transform={`rotate(${a} 24 24)`} />)}</g></svg>,
  cloud: <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 36h21a8 8 0 0 0 0-16 11 11 0 0 0-21 2 7 7 0 0 0 0 14z" fill="#C9D6EA" /></svg>,
  partly: <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="18" cy="17" r="8" fill="#FFC43D" /><path d="M16 38h20a7 7 0 0 0 0-14 10 10 0 0 0-19 2 6 6 0 0 0-1 12z" fill="#DCE5F2" /></svg>,
  rain: <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 30h22a7 7 0 0 0 0-14 10 10 0 0 0-20 2 6 6 0 0 0-2 12z" fill="#AFC0D8" /><g stroke="#5BAEFF" strokeWidth="2.6" strokeLinecap="round"><line x1="17" y1="34" x2="15" y2="40" /><line x1="25" y1="34" x2="23" y2="40" /><line x1="33" y1="34" x2="31" y2="40" /></g></svg>,
};

/** Where the flight is, in the words the Command Centre arranges itself by. */
export type Stage = "gate" | "depart" | "cruise" | "arrive" | "done";
export function stageOf(phase: string, completed: boolean): Stage {
  if (completed || phase === "TAXI_IN" || phase === "COMPLETED" || phase === "PARKED") return "done";
  if (phase === "TAKEOFF" || phase === "CLIMB") return "depart";
  if (phase === "CRUISE") return "cruise";
  if (phase === "DESCENT" || phase === "APPROACH" || phase === "LANDING") return "arrive";
  return "gate";
}

export function CommandCentre() {
  const L = useLive();
  const mode = useApp((s) => s.mode);
  const lean = useLook() === "avionics";
  if (mode === "none") return null;
  return (
    <section className={`cc${lean ? " cc-lean" : ""}`} data-stage={stageOf(L.phase, L.completed)} aria-label="Command Centre">
      <div className="cc-col cc-left">
        <LiveFlightPanel />
        {/* At the gate: the weather where you are. After that: where you're going. */}
        {stageOf(L.phase, L.completed) === "gate"
          ? <WeatherPanel icao={L.plan?.origin.icao ?? L.flight?.departureIcao ?? null} name={short(L.plan?.origin.name ?? L.flight?.departureName)} />
          : <WeatherPanel icao={L.plan?.destination.icao ?? L.flight?.arrivalIcao ?? null} name={short(L.plan?.destination.name ?? L.flight?.arrivalName)} />}
        <RecentFlights />
      </div>
      <MapPanel />
      {/* Glass cockpit keeps the Overview to the trip and the map; the EFB is in More. */}
      {lean ? null : <EfbPanel />}
    </section>
  );
}

/* ---------------- left: the live flight ---------------- */
function LiveFlightPanel() {
  const L = useLive();
  const f = L.frame, fl = L.flight, plan = L.plan;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const dep = fl?.departureIcao ?? plan?.origin.icao ?? "····";
  const arr = fl?.arrivalIcao ?? plan?.destination.icao ?? "····";
  const depName = short(fl?.departureName ?? plan?.origin.name);
  const arrName = short(fl?.arrivalName ?? plan?.destination.name);
  const type = fl?.aircraft?.icaoType ?? plan?.aircraftIcao ?? null;
  const pct = Math.round((L.progress ?? 0) * 100);
  const alt = f?.position.altMslFt ?? null;
  const altTxt = alt == null ? "—" : alt >= 18000 ? `FL${String(Math.round(alt / 100)).padStart(3, "0")}` : `${fmt(alt)} ft`;
  const state = L.isDemo ? "Demo flight" : L.completed ? "Last flight" : fl ? "Live flight" : "Ready";
  const d = new Date(now);
  const tod = L.tod && !L.tod.pastTod && L.tod.minutesToTod !== null ? Math.max(1, Math.round(L.tod.minutesToTod)) : null;
  return (
    <div className="gp-panel cc-flight">
      <div className="gp-panel-h">
        <span className={fl && !L.completed ? "gp-live" : "cc-state"}>{state}</span>
        <span className="gp-grow" />
        <span className="cc-date gp-num">{d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · {d.toISOString().slice(11, 16)}Z</span>
      </div>
      <div className="cc-pad">
        <div className="cc-route">
          <div><b className="gp-num">{dep}</b><small>{depName ?? "Departure"}</small></div>
          <div className="cc-route-line" aria-hidden="true"><i />{I.plane}<i /></div>
          <div className="r"><b className="gp-num">{arr}</b><small>{arrName ?? "Arrival"}</small></div>
        </div>
        <div className="cc-type">{type && <span>{type}</span>}<span className="gp-chip">{PHASE[L.phase] ?? L.phase.charAt(0) + L.phase.slice(1).toLowerCase().replace(/_/g, " ")}</span></div>
        <div className="cc-prog">
          <div className="gp-progress" role="progressbar" aria-label="Flight progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /><span className="cc-prog-ac" style={{ left: `${pct}%` }}>{I.plane}</span></div>
          <div className="cc-prog-l"><span><b>{dep}</b> (DEP)</span><span className="c"><b className="gp-num">{pct}%</b>Flight progress</span><span className="r"><b>{arr}</b> (ARR)</span></div>
        </div>
        <div className="cc-stats">
          <div className="gp-stat"><span className="gp-ic">{I.alt}</span><span className="gp-label">Altitude</span><b>{altTxt}</b></div>
          <div className="gp-stat"><span className="gp-ic">{I.gauge}</span><span className="gp-label">Ground speed</span><b>{f?.speed.gsKt == null ? "—" : `${fmt(f.speed.gsKt)} kt`}</b></div>
          <div className="gp-stat"><span className="gp-ic">{I.fuel}</span><span className="gp-label">Fuel on board</span><b>{tonnes(f?.fuel.totalKg)}</b></div>
        </div>
        {stageOf(L.phase, L.completed) === "gate" && plan?.scheduledOff ? (
          <a className="gp-alert" href="#/briefing"><span className="gp-ic">{I.info}</span><span style={{ flex: 1 }}><b>Take-off planned {zulu(plan.scheduledOff * 1000)}</b><small>{plan.origin.runway ? `Runway ${plan.origin.runway}` : "Runway from the plan"}{plan.sid ? ` · ${plan.sid}` : ""}</small></span><span className="gp-ic">{I.chev}</span></a>
        ) : tod !== null ? (
          <a className="gp-alert" href="#/flight"><span className="gp-ic">{I.info}</span><span style={{ flex: 1 }}><b>Top of descent in {tod} min</b><small>{L.tod?.targetLabel ? `Descend to ${L.tod.targetLabel}` : "Prepare for descent"}</small></span><span className="gp-ic">{I.chev}</span></a>
        ) : L.etaLanding ? (
          <a className="gp-alert" href="#/flight"><span className="gp-ic">{I.info}</span><span style={{ flex: 1 }}><b>Landing about {zulu(L.etaLanding)}</b><small>{L.toGoNm != null ? `${fmt(L.toGoNm)} nm to go` : "On the way"}{L.fuelAtDestinationKg != null ? ` · ${tonnes(L.fuelAtDestinationKg)} at ${arr}` : ""}</small></span><span className="gp-ic">{I.chev}</span></a>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------- left: weather at the destination (live METAR) ---------------- */
function WeatherPanel({ icao, name }: { icao: string | null; name: string | null }) {
  const q = usePoll(icao ? () => getMetar([icao]) : null, 10 * 60_000, [icao]);
  const m = q.data?.[0] ?? null;
  const covers = m?.clouds.map((c) => c.cover) ?? [];
  const wet = m ? /\b[-+]?(RA|SHRA|TSRA|DZ|SN|TS)\b/.test(m.raw) : false;
  const icon = !m ? I.cloud : wet ? I.rain : covers.some((c) => c === "BKN" || c === "OVC") ? I.cloud : covers.some((c) => c === "FEW" || c === "SCT") ? I.partly : I.sun;
  const sky = !m ? "" : wet ? "Rain" : covers.includes("OVC") ? "Overcast" : covers.includes("BKN") ? "Broken cloud" : covers.includes("SCT") ? "Scattered cloud" : covers.includes("FEW") ? "Few clouds" : "Clear";
  return (
    <div className="gp-panel cc-wx">
      <div className="gp-panel-h"><span>Live weather</span>{icao && <span className="cc-faint">· {icao}</span>}<span className="gp-grow" />{m?.observed && <span className="cc-faint gp-num">METAR {m.observed.slice(11, 16)}Z</span>}</div>
      <div className="cc-pad">
        {!icao ? <p className="cc-empty">Load a flight plan to see the weather where you're going.</p>
          : !m ? <p className="cc-empty">{q.loading ? `Getting the latest report for ${icao}…` : `No report for ${icao} right now.`}</p>
          : (
            <div className="cc-wx-row">
              <span className="cc-wx-ic">{icon}</span>
              <div className="cc-wx-t"><b className="gp-num">{m.tempC != null ? `${m.tempC}°C` : "—"}</b><small>{sky}{name ? ` · ${name}` : ""}</small></div>
              <div className="cc-wx-kv">
                <span className="gp-label">Wind</span><b className="gp-num">{m.windKt == null ? "—" : m.windDir === "VRB" ? `VRB/${m.windKt} kt` : `${String(m.windDir ?? 0).padStart(3, "0")}°/${m.windKt} kt${m.gustKt ? ` G${m.gustKt}` : ""}`}</b>
                <span className="gp-label">Visibility</span><b className="gp-num">{m.visibility ?? "—"}</b>
                <span className="gp-label">QNH</span><b className="gp-num">{m.qnhHpa != null ? `${m.qnhHpa} hPa` : "—"}</b>
              </div>
            </div>
          )}
        {m && <p className="cc-raw gp-num" title="The raw report">{m.raw}</p>}
      </div>
    </div>
  );
}

/* ---------------- left: recent flights from your logbook ---------------- */
function RecentFlights() {
  const { flights } = useFlights();
  const done = (flights ?? []).filter((x) => x.status === "completed").slice(0, 3);
  return (
    <div className="gp-panel cc-recent">
      <div className="gp-panel-h"><span>Recent flights</span><span className="gp-grow" /><a className="cc-link" href="#/logbook">View all {I.chev}</a></div>
      <div className="cc-pad cc-list">
        {flights === null ? <p className="cc-empty">Loading your logbook…</p>
          : !done.length ? <p className="cc-empty">Your finished flights will appear here.</p>
          : done.map((x) => (
            <a key={x.id} className="cc-row" href={`#/logbook/${x.id}`}>
              <span><b className="gp-num">{x.departureIcao ?? "?"} → {x.arrivalIcao ?? "?"}</b><small className="gp-num">{new Date(x.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</small></span>
              <span className="cc-row-type">{x.aircraft?.icaoType ?? x.plan?.aircraftIcao ?? ""}</span>
              <span className="cc-ok">{x.landings[0] ? `${Math.round(Math.abs(x.landings[0].touchdownVsFpm ?? 0))} fpm` : "Logged"}</span>
            </a>
          ))}
      </div>
    </div>
  );
}

/* ---------------- centre: the map ---------------- */
function MapPanel() {
  const L = useLive();
  const trail = useApp((s) => s.trail);
  const f = L.frame;
  const [three, setThree] = useState(() => { try { return localStorage.getItem("glidepath.cc3d") === "1"; } catch { return false; } });
  const [follow, setFollow] = useState(true);
  const set3 = (v: boolean) => { setThree(v); try { localStorage.setItem("glidepath.cc3d", v ? "1" : "0"); } catch { /* private */ } };
  const aircraft = f && f.attitude.headingTrueDeg !== null ? { lat: f.position.lat, lon: f.position.lon, hdg: f.attitude.headingTrueDeg, alt: f.position.altMslFt, pitch: f.attitude.pitchDeg, bank: f.attitude.bankDeg } : null;
  const wind = f?.environment.windKt != null && f.environment.windDirDeg != null ? `${String(Math.round(f.environment.windDirDeg)).padStart(3, "0")}° / ${Math.round(f.environment.windKt)} kt` : "—";
  const pct = Math.max(0, Math.min(1, L.progress ?? 0));
  // the strip's profile: a gentle arc from departure to arrival with your aircraft on it
  const px = 12 + pct * 576, py = 40 - Math.sin(pct * Math.PI) * 26;
  return (
    <div className="gp-panel cc-map">
      <div className="gp-panel-h">
        <span className="cc-h-ic">{I.map}</span><span className="gp-live">Live map</span>
        <span className="gp-grow" />
        <div className="gp-seg" role="group" aria-label="Map view"><button className={three ? "on" : ""} onClick={() => set3(true)}>3D</button><button className={three ? "" : "on"} onClick={() => set3(false)}>2D</button></div>
        <a className="cc-icon-btn" href="#/map" aria-label="Open the full map" title="Open the full map">{I.expand}</a>
      </div>
      <div className="cc-map-body">
        {aircraft ? (
          <MapView trail={trail} plan={L.plan} aircraft={aircraft} follow={follow} threeD={three} lite onUserMove={() => setFollow(false)} agl={f?.position.altAglFt ?? null} onGround={!!f?.position.onGround} />
        ) : <div className="cc-empty cc-map-empty">Your aircraft shows here once the sim sends a position.</div>}
        {aircraft && !follow && <button className="cc-recentre" onClick={() => setFollow(true)}>Re-centre</button>}
      </div>
      <div className="cc-strip">
        <div><span className="gp-label">GS</span><b className="gp-num">{f?.speed.gsKt == null ? "—" : `${fmt(f.speed.gsKt)} kt`}</b></div>
        <div><span className="gp-label">TAS</span><b className="gp-num">{f?.speed.tasKt == null ? "—" : `${fmt(f.speed.tasKt)} kt`}</b></div>
        <div><span className="gp-label">Heading</span><b className="gp-num">{f?.attitude.headingMagDeg == null ? "—" : `${String(Math.round(f.attitude.headingMagDeg) % 360).padStart(3, "0")}°`}</b></div>
        <div><span className="gp-label">Wind</span><b className="gp-num">{wind}</b></div>
      </div>
      <svg className="cc-arc" viewBox="0 0 600 52" preserveAspectRatio="none" aria-hidden="true">
        <path d="M12 40 Q300 -12 588 40" fill="none" className="cc-arc-bg" />
        <path d="M12 40 Q300 -12 588 40" fill="none" className="cc-arc-fg" pathLength={1} strokeDasharray={`${pct} 1`} />
        <circle cx="12" cy="40" r="4" className="cc-arc-end" /><circle cx="588" cy="40" r="4" className="cc-arc-end" />
        <g transform={`translate(${px} ${py})`}><circle r="9" className="cc-arc-halo" /><path d="M-7 -1.2h10l3 1.2-3 1.2h-10zM-4 -1.2l-2.5-4h2.2l3.2 4zM-4 1.2l-2.5 4h2.2l3.2-4z" className="cc-arc-ac" /></g>
      </svg>
    </div>
  );
}

/* ---------------- right: the EFB (follows the flight) ---------------- */
type Tab = "briefing" | "loadsheet" | "checklist" | "arrival" | "landing";
const AUTO_TAB: Record<Stage, Tab> = { gate: "briefing", depart: "checklist", cruise: "arrival", arrive: "arrival", done: "landing" };
const TAB_LABEL: Record<Tab, string> = { briefing: "Briefing", loadsheet: "Loadsheet", checklist: "Checklist", arrival: "Arrival", landing: "Landing" };
function EfbPanel() {
  const L = useLive();
  const stage = stageOf(L.phase, L.completed);
  const landed = !!L.flight?.landings.length;
  // Your own pick wins for the rest of this stage; the next stage brings its own page forward.
  const [picks, setPicks] = useState<Partial<Record<Stage, Tab>>>(() => { try { return JSON.parse(sessionStorage.getItem("glidepath.ccTabs") ?? "{}"); } catch { return {}; } });
  const pick = (t: Tab) => setPicks((p) => { const n = { ...p, [stage]: t }; try { sessionStorage.setItem("glidepath.ccTabs", JSON.stringify(n)); } catch { /* private */ } return n; });
  let tab: Tab = picks[stage] ?? AUTO_TAB[stage];
  if (tab === "landing" && !landed) tab = "arrival";
  const tabs: Tab[] = ["briefing", "loadsheet", "checklist", "arrival", ...(landed ? ["landing" as Tab] : [])];
  return (
    <div className="gp-panel cc-efb">
      <div className="gp-panel-h"><span className="cc-h-ic">{I.book}</span><span>EFB</span><span className="cc-dot" aria-hidden="true" /><span className="gp-grow" /><span className="cc-stage">{STAGE_LABEL[stage]}</span><a className="cc-icon-btn" href="#/briefing" aria-label="Open the briefing" title="Open the full briefing">{I.expand}</a></div>
      <nav className="gp-tabs" aria-label="EFB">
        {tabs.map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => pick(t)}>{TAB_LABEL[t]}{t === AUTO_TAB[stage] && <i className="cc-now" aria-label="(now)" />}</button>)}
        <a href="#/charts">Charts</a>
        <a href="#/performance">Performance</a>
      </nav>
      <div className="cc-efb-body" key={tab}>
        {tab === "checklist" ? <ChecklistTab /> : tab === "landing" ? <LandingTab /> : !L.plan ? (
          <div className="cc-pad"><p className="cc-empty">No flight plan yet. Bring in your SimBrief OFP and the briefing, loadsheet and arrival fill in here.</p><SimbriefImport /></div>
        ) : tab === "briefing" ? <BriefingTab /> : tab === "loadsheet" ? <LoadsheetTab /> : <ArrivalTab />}
      </div>
    </div>
  );
}
const STAGE_LABEL: Record<Stage, string> = { gate: "At the gate", depart: "Departure", cruise: "Cruise", arrive: "Arrival", done: "Arrived" };

function ArrivalTab() {
  const L = useLive();
  const plan = L.plan;
  const icao = plan?.destination.icao ?? L.flight?.arrivalIcao ?? null;
  const q = usePoll(icao ? () => getMetar([icao]) : null, 10 * 60_000, [icao]);
  const m = q.data?.[0] ?? null;
  if (!plan) return null;
  const minFuel = (plan.fuelReserveKg ?? 0) + (plan.fuelAltnKg ?? 0);
  const atDest = L.fuelAtDestinationKg;
  const tod = L.tod && !L.tod.pastTod && L.tod.minutesToTod !== null ? Math.max(1, Math.round(L.tod.minutesToTod)) : null;
  return (
    <div className="cc-pad">
      <div className="cc-arr-h"><b className="gp-num">{plan.destination.icao}</b><span>{short(plan.destination.name) ?? ""}</span></div>
      <div className="cc-arr-grid">
        <div className="gp-stat"><span className="gp-label">Runway</span><b>{plan.destination.runway ?? "—"}</b></div>
        <div className="gp-stat"><span className="gp-label">Landing</span><b>{zulu(L.etaLanding)}</b></div>
        <div className="gp-stat"><span className="gp-label">{tod !== null ? "Start down" : "To go"}</span><b>{tod !== null ? `${tod} min` : L.toGoNm != null ? `${fmt(L.toGoNm)} nm` : "—"}</b></div>
      </div>
      <div className="gp-kv"><span>Arrival</span><b>{plan.star ?? "—"}</b></div>
      <div className="gp-kv"><span>Field elevation</span><b>{plan.destination.elevationFt != null ? `${fmt(plan.destination.elevationFt)} ft` : "—"}</b></div>
      <div className="gp-kv"><span>Fuel on landing</span><b className={atDest != null && minFuel > 0 && atDest < minFuel ? "cc-warn" : ""}>{tonnes(atDest)}</b></div>
      <div className="gp-kv"><span>Reserve + alternate</span><b>{minFuel ? tonnes(minFuel) : "—"}</b></div>
      <div className="gp-kv"><span>Alternate</span><b>{plan.alternate ?? "—"}</b></div>
      <div className="cc-ofp-sec">Weather at {plan.destination.icao}</div>
      {m ? (<>
        <div className="gp-kv"><span>Wind</span><b>{m.windKt == null ? "—" : m.windDir === "VRB" ? `VRB/${m.windKt} kt` : `${String(m.windDir ?? 0).padStart(3, "0")}°/${m.windKt} kt${m.gustKt ? ` G${m.gustKt}` : ""}`}</b></div>
        <div className="gp-kv"><span>QNH</span><b>{m.qnhHpa != null ? `${m.qnhHpa} hPa` : "—"}</b></div>
        <p className="cc-raw gp-num">{m.raw}</p>
      </>) : <p className="cc-empty">{q.loading ? "Getting the latest report…" : "No report right now."}</p>}
      <div className="cc-btns"><a className="gp-btn" href="#/approach">Landing helper</a><a className="gp-btn" href="#/charts">Charts</a></div>
    </div>
  );
}

function LandingTab() {
  const L = useLive();
  const l = L.flight?.landings[L.flight.landings.length - 1];
  if (!l) return null;
  return (
    <div className="cc-pad cc-land">
      <div className="cc-land-grade"><b>{l.grade}</b><span className="gp-num">{Math.round(l.score)} / 100</span></div>
      <p className="cc-land-v">{l.verdict}</p>
      <div className="gp-kv"><span>Touchdown</span><b>{l.touchdownVsFpm != null ? `${Math.round(Math.abs(l.touchdownVsFpm))} fpm` : "—"}</b></div>
      <div className="gp-kv"><span>G-force</span><b>{l.peakG != null ? `${l.peakG.toFixed(2)} g` : "—"}</b></div>
      <div className="gp-kv"><span>Speed</span><b>{l.iasKt != null ? `${Math.round(l.iasKt)} kt` : "—"}</b></div>
      <div className="gp-kv"><span>Runway</span><b>{l.runway ? `${l.runway.ident} · ${fmt(l.runway.distanceFromThresholdFt)} ft in` : "—"}</b></div>
      <div className="gp-kv"><span>Bounces</span><b>{l.bounces}</b></div>
      {L.flight && <a className="gp-btn primary cc-ofp-btn" href={`#/review/${L.flight.id}`}>Open the debrief</a>}
    </div>
  );
}

function BriefingTab() {
  const { plan } = useLive();
  if (!plan) return null;
  const date = plan.scheduledOut ? new Date(plan.scheduledOut * 1000) : new Date(plan.fetchedAt);
  const fuel: Array<[string, number | null | undefined]> = [["Block fuel", plan.fuelRampKg], ["Trip fuel", plan.fuelBurnKg], ["Contingency", plan.fuelContKg], ["Alternate", plan.fuelAltnKg], ["Reserve", plan.fuelReserveKg], ["Taxi", plan.fuelTaxiKg], ["Extra", plan.fuelExtraKg]];
  return (
    <div className="cc-pad">
      <div className="cc-ofp">
        <div className="cc-ofp-h"><span className="cc-ofp-src">{plan.source === "simbrief" ? "SimBrief" : "MSFS plan"}</span><b>OFP</b></div>
        <div className="gp-kv"><span>Flight</span><b>{plan.callsign ?? (plan.flightNumber ? `${plan.airline ?? ""}${plan.flightNumber}` : "—")}</b></div>
        <div className="gp-kv"><span>From</span><b>{plan.origin.icao}{plan.origin.runway ? ` · RWY ${plan.origin.runway}` : ""}</b></div>
        <div className="gp-kv"><span>To</span><b>{plan.destination.icao}{plan.destination.runway ? ` · RWY ${plan.destination.runway}` : ""}</b></div>
        <div className="gp-kv"><span>Alternate</span><b>{plan.alternate ?? "—"}</b></div>
        <div className="gp-kv"><span>Date</span><b>{date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })}</b></div>
        <div className="gp-kv"><span>Aircraft</span><b>{plan.aircraftIcao ?? "—"}{plan.registration ? ` · ${plan.registration}` : ""}</b></div>
        <div className="gp-kv"><span>Cruise</span><b>{plan.cruiseAltitudeFt ? `FL${Math.round(plan.cruiseAltitudeFt / 100)}` : "—"}{plan.costIndex ? ` · CI ${plan.costIndex}` : ""}</b></div>
        <div className="cc-ofp-sec">Route</div>
        <p className="cc-ofp-route gp-num">{plan.sid ? `${plan.sid} ` : ""}{plan.route || "Direct"}{plan.star ? ` ${plan.star}` : ""}</p>
        <div className="cc-ofp-sec">Fuel</div>
        {fuel.filter(([, v]) => v != null).map(([k, v]) => <div key={k} className="gp-kv"><span>{k}</span><b>{tonnes(v)}</b></div>)}
        {plan.ofpUrl && <a className="gp-btn cc-ofp-btn" href={plan.ofpUrl} target="_blank" rel="noopener">Open the full OFP</a>}
      </div>
    </div>
  );
}

function LoadsheetTab() {
  const { plan } = useLive();
  if (!plan) return null;
  const rows: Array<[string, string]> = [
    ["Passengers", plan.paxCount != null ? String(plan.paxCount) : "—"],
    ["Payload", tonnes(plan.payloadKg)],
    ["Zero fuel weight", tonnes(plan.zfwKg)],
    ["Block fuel", tonnes(plan.fuelRampKg)],
    ["Takeoff fuel", tonnes(plan.fuelTakeoffKg)],
    ["Takeoff weight", tonnes(plan.towKg)],
    ["Trip fuel", tonnes(plan.fuelBurnKg)],
    ["Landing weight", tonnes(plan.ldwKg)],
    ["Average wind", plan.avgWindKt != null ? `${plan.avgWindKt > 0 ? "+" : ""}${Math.round(plan.avgWindKt)} kt` : "—"],
  ];
  const has = plan.zfwKg != null || plan.towKg != null || plan.payloadKg != null;
  return (
    <div className="cc-pad">
      {!has && <p className="cc-empty">This plan has no weights. Plans from SimBrief include the full loadsheet.</p>}
      {rows.map(([k, v]) => <div key={k} className="gp-kv"><span>{k}</span><b>{v}</b></div>)}
      <a className="gp-btn cc-ofp-btn" href="#/performance">Takeoff and landing performance</a>
    </div>
  );
}

function ChecklistTab() {
  const L = useLive();
  const frame = L.frame;
  const [rev, setRev] = useState(0);
  useEffect(() => { const on = () => setRev((n) => n + 1); window.addEventListener("gp-checklists", on); window.addEventListener("storage", on); return () => { window.removeEventListener("gp-checklists", on); window.removeEventListener("storage", on); }; }, []);
  const saved = useMemo(() => loadChecks(), [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const family: Family = familyFor(L.flight?.aircraft?.icaoType ?? L.plan?.aircraftIcao) ?? saved.family ?? "airbus";
  const ticks = saved.flight === (L.flight?.id ?? null) ? saved.ticks : {};
  const all = useMemo(() => lists(family), [family]);
  const rows = all.map((l) => {
    const done = l.items.filter((it, i) => ticks[`${l.id}:${i}`] || (frame && it.auto ? it.auto(frame) === true : false)).length;
    return { l, done, total: l.items.length };
  });
  const complete = rows.filter((r) => r.done === r.total).length;
  return (
    <div className="cc-pad">
      <div className="cc-ck-h"><span>{family === "airbus" ? "Airbus" : "Boeing"} checklists</span><b className="gp-num">{complete} / {rows.length}</b></div>
      <div className="gp-progress" style={{ margin: "8px 0 12px" }}><i style={{ width: `${(complete / Math.max(1, rows.length)) * 100}%` }} /></div>
      {rows.map(({ l, done, total }) => (
        <a key={l.id} className={`gp-check${done === total ? " done" : ""}${l.phases.includes(L.phase) ? " now" : ""}`} href="#/checklists">
          <i aria-hidden="true" /><span style={{ flex: 1 }}>{l.title}</span><small className="gp-num">{done}/{total}</small>
        </a>
      ))}
    </div>
  );
}
