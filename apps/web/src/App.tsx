import { UiSounds } from "./components/UiSounds";
import { Avatar } from "./components/Avatar";
import { Overlay } from "./screens/Overlay";
import { ApproachScreen } from "./screens/Approach";
import { currentLook } from "./components/Look";
import { Celebrate } from "./components/Celebrate";
import { Fragment, lazy, Suspense, type ComponentType } from "react";
import { useWallpaper } from "./components/Wallpaper";
import { FirstOfficer } from "./components/FirstOfficer";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, Mark } from "./components/ui";
import { activeBridge, BridgeClient, adoptLocalToken, consumePairingLink, detectBridgeUrl, isStandalone, setActiveBridge } from "./data/bridge";
import { startPrefsSync } from "./data/prefsSync";
import { startUnloadFlush } from "./data/unload";

/*
 * Open where you left off: the Home Screen app (and a plain visit to the app's address)
 * comes back to the page you were last on instead of Home.
 */
const LAST = "glidepath.lastRoute";
(() => {
  try {
    const h = location.hash, last = localStorage.getItem(LAST);
    const pairing = /(^#|[?&])(bridge|token|pc)=/.test(h);
    const gpk = /[?&]gpk=([^&]*)/.exec(h)?.[1];
    const fresh = h === "" || h === "#" || h === "#/" || /^#\/home(\?gpk=[^&]*)?$/.test(h);
    if (last && /^#\/[a-z]/.test(last) && !pairing && (isStandalone() || fresh)) history.replaceState(null, "", location.pathname + location.search + last + (gpk ? `${last.includes("?") ? "&" : "?"}gpk=${gpk}` : ""));
    window.addEventListener("hashchange", () => { if (/^#\/[a-z]/.test(location.hash)) localStorage.setItem(LAST, location.hash.replace(/[?&]gpk=[^&]*/, "")); });
  } catch { /* storage off */ }
})();
import { findBridgeOnNetwork, initCloud, saveBridge, syncFlights, useCloud } from "./data/cloud";
import type { FlightSummary } from "@glidepath/protocol";
import { activeDemo, startDemo, stopDemo } from "./data/demo";
import { useFmsSync } from "./data/fmsSync";
import { useProcPlanWatch } from "./data/procPlan";
import { useLive } from "./data/derive";
import { initAutoConnect, tryRelay } from "./data/connect";
import { UpdateCenter } from "./components/UpdateCenter";
import { FlightCompletePrompt } from "./components/FlightReview";
import { APP_VERSION, LAUNCH_NAME, WhatsNew } from "./components/WhatsNew";
import { SideClock } from "./components/Clock";
import { initSync } from "./data/sync";
import { settingsStore, store, useApp, useSettings } from "./data/store";
import { onNewSimbriefPlan, startPlanSync } from "./data/plan";
import { postFlightMessage } from "./components/Glideslope";
import { Launcher } from "./components/Launcher";
import { cloudBases } from "./data/cloud";
import { GlideslopeBanners, useFlightMessages, useApproachCoach } from "./components/Glideslope";
import { Account, ForgotPassword, ResetPassword } from "./screens/Account";
import { DemoGuide, FirstRun, needsFirstRun, Tour } from "./screens/FirstRun";
import { SignInGate } from "./screens/SignInGate";
import { FoBanner, joinSeatFromHash } from "./components/SecondSeat";
import { useCallouts } from "./data/copilot";
import { Home } from "./screens/Home";
import { MapScreen } from "./screens/MapScreen";
import { FlightScreen } from "./screens/Flight";
import { applyGlass } from "./glassLevel";
import { ScreenGuard } from "./components/ScreenGuard";
import { ApproachVoice } from "./screens/Approach";
import { CabinChimes } from "./components/CabinChimes";
import { AirshowSwitch, NightCockpit, NightToggle } from "./components/NightCockpit";
import { startCrewShare } from "./data/crews";
import { initLive } from "./data/live";
import { reviewApproach } from "@glidepath/flight-engine";
initLive();
startCrewShare();
if (location.search.includes("gpdebug")) Object.assign(window, { __gpStore: store, __gpReview: reviewApproach, __gpBridge: activeBridge, __gpDemo: activeDemo });
import { BridgeIconTip } from "./components/InstallCard";
import { Glance } from "./screens/Glance";

/* Screens you open less often load when first opened (and in the background a few seconds after start,
   so they still work offline): the app starts with much less to download and run. */
const lazyNamed = <M, K extends keyof M>(load: () => Promise<M>, name: K) => lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType<any> })));
const LOADERS: Array<() => Promise<unknown>> = [];
const later = <M,>(load: () => Promise<M>) => { LOADERS.push(load); return load; };
const load_Support = later(() => import("./screens/Support"));
const Support = lazyNamed(load_Support, "Support");
const load_Performance = later(() => import("./screens/Performance"));
const PerformanceScreen = lazyNamed(load_Performance, "PerformanceScreen");
const load_Updates = later(() => import("./screens/Updates"));
const UpdatesScreen = lazyNamed(load_Updates, "UpdatesScreen");
const load_Charts = later(() => import("./screens/Charts"));
const ChartsScreen = lazyNamed(load_Charts, "ChartsScreen");
const load_Remote = later(() => import("./screens/Remote"));
const RemoteScreen = lazyNamed(load_Remote, "RemoteScreen");
const load_Tools = later(() => import("./screens/Tools"));
const ToolsScreen = lazyNamed(load_Tools, "ToolsScreen");
const load_Checklists = later(() => import("./screens/Checklists"));
const ChecklistsScreen = lazyNamed(load_Checklists, "ChecklistsScreen");
const load_Briefing = later(() => import("./screens/Briefing"));
const BriefingScreen = lazyNamed(load_Briefing, "BriefingScreen");
const load_Cockpit = later(() => import("./screens/Cockpit"));
const CockpitScreen = lazyNamed(load_Cockpit, "CockpitScreen");
const load_Weather = later(() => import("./screens/Weather"));
const WeatherScreen = lazyNamed(load_Weather, "WeatherScreen");
const load_Copilot = later(() => import("./screens/Copilot"));
const CopilotScreen = lazyNamed(load_Copilot, "CopilotScreen");
const load_Logbook = later(() => import("./screens/Logbook"));
const Logbook = lazyNamed(load_Logbook, "Logbook");
const FlightDetail = lazyNamed(load_Logbook, "FlightDetail");
const load_Airports = later(() => import("./screens/Airports"));
const Airports = lazyNamed(load_Airports, "Airports");
const AirportPage = lazyNamed(load_Airports, "AirportPage");
const load_Settings = later(() => import("./screens/Settings"));
const SettingsScreen = lazyNamed(load_Settings, "SettingsScreen");
const load_CareerScreen = later(() => import("./screens/CareerScreen"));
const CareerScreen = lazyNamed(load_CareerScreen, "CareerScreen");
const load_Challenge = later(() => import("./screens/Challenge"));
const ChallengeScreen = lazyNamed(load_Challenge, "ChallengeScreen");
const load_Crews = later(() => import("./screens/Crews"));
const CrewsScreen = lazyNamed(load_Crews, "CrewsScreen");
const load_Scratchpad = later(() => import("./screens/Scratchpad"));
const ScratchpadScreen = lazyNamed(load_Scratchpad, "ScratchpadScreen");
const load_YearReview = later(() => import("./screens/YearReview"));
const YearReviewScreen = lazyNamed(load_YearReview, "YearReviewScreen");
/** Fetch every later screen in the background once the app has settled. */
export function preloadScreens() { for (const l of LOADERS) void l().catch(() => undefined); }

/* ---------- Scroll and titles when moving between screens ----------
 * A new screen starts at the top. Going back (to the screen you just came from)
 * returns you to where you were, e.g. down the logbook list. */
const scrollMemory = new Map<string, number>();
let prevHash = "", prevPrevHash = "";
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", (e) => {
    const main = document.getElementById("main");
    const from = new URL(e.oldURL).hash, to = location.hash;
    if (main) scrollMemory.set(from, main.scrollTop);
    const back = to === prevHash;
    prevPrevHash = prevHash; prevHash = from;
    void prevPrevHash;
    requestAnimationFrame(() => { const m = document.getElementById("main"); if (m) m.scrollTop = back ? scrollMemory.get(to) ?? 0 : 0; if (!back) window.scrollTo(0, 0); });
  });
}
const TITLES: Record<string, string> = { home: "", map: "Live map", flight: "Flight", remote: "Remote", logbook: "Logbook", review: "Flight review", copilot: "Copilot", charts: "Charts", checklists: "Checklists", briefing: "Briefing", performance: "Performance", approach: "Landing helper", tools: "Pilot tools", cockpit: "EFB", weather: "Weather", airports: "Airports", glance: "Glance", career: "Career", challenge: "Landing challenge", crews: "Crews", scratchpad: "Scratchpad", year: "Year in review", account: "Account", settings: "Settings", updates: "Updates", support: "Support" };

/* ---------- hash router (works on GitHub Pages and on the Bridge) ---------- */
export function useRoute(): string[] {
  const [hash, setHash] = useState(location.hash);
  const hashRef = useRef(location.hash);
  useEffect(() => {
    const on = () => {
      const next = location.hash;
      // No full-page snapshot (that stalled on iPad with glass everywhere): switch straight away and
      // let a light fade (CSS .page-enter) show the new screen. A deferred render would be restarted
      // by every live-data update, so it is done at once.
      setHash(next);
      hashRef.current = next;
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const path = hash.replace(/^#\/?/, "").split("?")[0] || "home";
  return path.split("/").filter(Boolean);
}
export const go = (path: string) => { location.hash = `#/${path}`; };

/* ---------- connection start-up ---------- */
/**
 * Opened from the PC's address on another device (http://192.168…:4810/app): that's the Bridge's own copy.
 * When the PC's relay link is up, move to the newest app on the website, already paired.
 */
function handOffToNewestApp(): void {
  // A Home Screen app must stay itself: moving to another address would open a browser page.
  if (isStandalone()) return;
  const lan = location.protocol === "http:" && location.pathname.startsWith("/app") && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (!lan) return;
  const go = async () => {
    const { token } = settingsStore.get();
    if (!token) return;
    try {
      const r = await fetch("/api/pclink", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (!r.ok) return;
      const j = (await r.json()) as { online?: boolean; bid?: string };
      if (j.online && j.bid) location.replace(`https://glidepath-ad9.pages.dev/app/#pc=${encodeURIComponent(j.bid)}&token=${encodeURIComponent(token)}`);
    } catch { /* stay on this copy */ }
  };
  window.setTimeout(() => void go(), 600);
}

export function connectFromSettings(): void {
  const url = detectBridgeUrl();
  const { token, pcRelay } = settingsStore.get();
  // Paired by code through the relay (the direct link was blocked on that network).
  if (pcRelay && token && location.protocol === "https:") {
    const go = () => setActiveBridge(new BridgeClient(location.origin, token, { urls: cloudBases(), token: "", pc: { bid: pcRelay, key: token } }));
    // The service address loads a moment after the app opens.
    if (cloudBases().length) go(); else { let n = 0; const t = window.setInterval(() => { if (cloudBases().length || ++n > 40) { clearInterval(t); if (cloudBases().length) go(); } }, 150); }
    return;
  }
  if (url && token) setActiveBridge(new BridgeClient(url, token));
}

/** Sidebar sections, like the iPad's own apps: the flight first, then tools, then you. */
const SECTION_BEFORE: Record<string, string> = { copilot: "Tools", career: "You" };

const NAV: Array<{ id: string; label: string; icon: () => ReactNode; mobile: boolean }> = [
  { id: "home", label: "Home", icon: Icon.home, mobile: true },
  { id: "map", label: "Live map", icon: Icon.map, mobile: true },
  { id: "flight", label: "Flight", icon: Icon.flight, mobile: true },
  { id: "remote", label: "Remote", icon: Icon.remote, mobile: true },
  { id: "logbook", label: "Logbook", icon: Icon.book, mobile: true },
  { id: "copilot", label: "Copilot", icon: Icon.headset, mobile: false },
  { id: "charts", label: "Charts", icon: Icon.chart, mobile: true },
  { id: "performance", label: "Performance", icon: Icon.perf, mobile: false },
  { id: "approach", label: "Landing helper", icon: Icon.approach, mobile: false },
  { id: "briefing", label: "Briefing", icon: Icon.briefing, mobile: false },
  { id: "checklists", label: "Checklists", icon: Icon.checklist, mobile: false },
  { id: "tools", label: "Pilot tools", icon: Icon.calc, mobile: false },
  { id: "cockpit", label: "EFB", icon: Icon.panel, mobile: false },
  { id: "weather", label: "Weather", icon: Icon.cloud, mobile: false },
  { id: "airports", label: "Airports", icon: Icon.tower, mobile: false },
  { id: "glance", label: "Glance mode", icon: Icon.expand, mobile: false },
  { id: "career", label: "Career", icon: Icon.career, mobile: false },
  { id: "crews", label: "Crews", icon: Icon.crew, mobile: false },
  { id: "scratchpad", label: "Scratchpad", icon: Icon.pencil, mobile: false },
  { id: "year", label: "Year in review", icon: Icon.spark, mobile: false },
  { id: "challenge", label: "Landing challenge", icon: Icon.trophy, mobile: false },
  { id: "account", label: "Account", icon: Icon.person, mobile: false },
  { id: "settings", label: "Settings", icon: Icon.gear, mobile: false },
];

/**
 * Background helpers that follow the live flight (spoken callouts, flight messages, approach coach,
 * wallpaper). They live in their own component so a live update redraws only them, not the whole app.
 */
function FlightWatchers() {
  const L = useLive();
  useProcPlanWatch(L.plan?.origin.icao.toUpperCase() ?? null, L.plan?.destination.icao.toUpperCase() ?? null);
  useCallouts();
  useFlightMessages();
  useApproachCoach();
  useWallpaper();
  return null;
}

export function App() {
  return (<><FlightWatchers /><AppShell /></>);
}

function AppShell() {
  // A few seconds after start, fetch the screens that load on demand, so they open instantly and work offline.
  useEffect(() => { const t = window.setTimeout(() => { const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback; if (ric) ric(preloadScreens); else preloadScreens(); }, 1500); return () => window.clearTimeout(t); }, []);
  const route = useRoute();
  useEffect(() => startPlanSync(() => settingsStore.get().simbriefUser ?? "", () => activeBridge()), []);
  useEffect(() => onNewSimbriefPlan((p) => postFlightMessage("New SimBrief flight loaded", `${p.origin.icao} to ${p.destination.icao}${p.callsign ? `, ${p.callsign}` : ""}. It's on your map and Flight screen.`, "info", "#/flight")), []);
  useEffect(() => { const t = TITLES[route[0] ?? "home"]; document.title = t ? `${t} · Glidepath` : "Glidepath"; }, [route[0]]);
  const s = useSettings();
  const mode = useApp((st) => st.mode);
  // Only the parts of the Bridge status this shell shows: picking the whole object re-drew every screen each time it arrived.
  const statusBridgeId = useApp((st) => st.status?.bridgeId ?? null);
  const statusHost = useApp((st) => st.status?.hostname ?? null);
  const statusBridgeV = useApp((st) => st.status?.bridgeVersion ?? null);

  useEffect(() => {
    consumePairingLink();
    connectFromSettings();
    startPrefsSync();
    startUnloadFlush();
    void adoptLocalToken().then((ok) => { if (ok) connectFromSettings(); });
    // No more jumping to another address: the Bridge now keeps its copy of the app as new as the website's (1.6.1),
    // so the device stays on the page it opened, already paired. (handOffToNewestApp is kept for reference.)
    void handOffToNewestApp;
    if (!settingsStore.get().token && new URLSearchParams(location.search).get("demo") === "1") startDemo();
    void initCloud().then(() => { initAutoConnect(); initSync(); });
  }, []);

  // Signed in but not paired on this device: look for one of the account's PCs on this Wi-Fi.
  const cloud = useCloud();
  useEffect(() => {
    if (cloud.status !== "ready" || !cloud.active || activeBridge() || store.get().mode === "demo") return;
    let gone = false;
    void findBridgeOnNetwork().then((b) => {
      if (gone || activeBridge()) return;
      if (!b) { void tryRelay(); return; } // not on this Wi-Fi: connect through the account instead
      settingsStore.set({ bridgeUrl: b.url, token: b.token });
      connectFromSettings();
    });
    return () => { gone = true; };
  }, [cloud.status, cloud.active]);

  // Connected and signed in: remember this PC on the account, and copy finished flights.
  const lastDone = useApp((st) => (st.lastFlight?.status === "completed" ? st.lastFlight.id : null));
  useEffect(() => {
    const b = activeBridge();
    if (mode !== "bridge" || !b || cloud.status !== "ready" || !cloud.active || !statusBridgeId) return;
    const { token } = settingsStore.get();
    if (b.isRelay) { void b.get<FlightSummary[]>("/api/flights?limit=500").then(syncFlights).catch(() => undefined); return; }
    void b.get<{ bridgeId: string; addresses: string[]; port: number }>("/api/lan")
      .then((lan) => saveBridge({ bridgeId: lan.bridgeId, name: statusHost ?? "", addresses: lan.addresses, port: lan.port, token }))
      .catch(() => undefined);
    void b.get<FlightSummary[]>("/api/flights?limit=500").then(syncFlights).catch(() => undefined);
  }, [mode, cloud.status, cloud.active, statusBridgeId, lastDone]);

  useEffect(() => {
    document.documentElement.dataset.accent = s.accent;
    document.documentElement.dataset.glass = s.reduceTransparency ? "solid" : "glass";
  }, [s.accent, s.reduceTransparency]);

  // Liquid Glass strength (Settings → Appearance). 95 = clear glass with bright, thick edges.
  useEffect(() => applyGlass(s.glassLevel ?? 95), [s.glassLevel]);


  // Light / dark / follow the device.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      // ?theme=dark|light (used by the website's iPad preview) overrides without saving.
      const forced = new URLSearchParams(location.search).get("theme");
      // Cockpit, Sunset and Neon are dark designs: they always use the dark theme.
      // Night cockpit is red on black: always the dark theme underneath.
      const theme = currentLook() !== "glass" || s.nightRed ? "dark" : forced === "dark" || forced === "light" ? forced : (s.theme ?? "system") === "system" ? (mq.matches ? "light" : "dark") : s.theme;
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#DCE8F7" : "#03050C");
    };
    apply();
    mq.addEventListener("change", apply);
    window.addEventListener("glidepath-look", apply);
    return () => { mq.removeEventListener("change", apply); window.removeEventListener("glidepath-look", apply); };
  }, [s.theme, s.nightRed]);

  // Liquid hover (mouse and Apple Pencil hover): the glass highlight follows the pointer on every
  // glass surface; tiles tilt toward it and buttons lean toward it like a magnet.
  useEffect(() => {
    let raf = 0;
    let last: HTMLElement | null = null;
    const TILT = ".more-tile, .b-card, .b-tile, .launch-app";
    const MAGNET = ".btn, .chip, .v2-pill";
    const reset = (el: HTMLElement) => { el.style.removeProperty("transform"); el.style.removeProperty("translate"); };
    const on = (e: PointerEvent) => {
      if (e.pointerType === "touch") return; // fingers: nothing moves or restyles under a tap
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const t = e.target as Element | null;
        const glass = t?.closest?.(".glass") as HTMLElement | null;
        if (glass) { const r = glass.getBoundingClientRect(); glass.style.setProperty("--mx", `${e.clientX - r.left}px`); glass.style.setProperty("--my", `${e.clientY - r.top}px`); }
        const el = t?.closest?.(`${TILT}, ${MAGNET}, .seg, .ts-chip`) as HTMLElement | null;
        if (last && last !== el) reset(last);
        last = el;
        if (!el || e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
          if (el) { const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); }
          return;
        }
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        el.style.setProperty("--mx", `${x}px`); el.style.setProperty("--my", `${y}px`);
        if (el.matches(TILT)) el.style.setProperty("transform", `perspective(900px) rotateX(${(-(y / r.height - 0.5) * 9).toFixed(2)}deg) rotateY(${((x / r.width - 0.5) * 9).toFixed(2)}deg) translateY(-3px)`, "important");
        else if (el.matches(MAGNET) && r.width < 360) el.style.translate = `${((x - r.width / 2) * 0.16).toFixed(1)}px ${((y - r.height / 2) * 0.22).toFixed(1)}px`;
      });
    };
    const out = (e: PointerEvent) => { if (last && !(e.relatedTarget instanceof Node && last.contains(e.relatedTarget))) { reset(last); last = null; } };
    window.addEventListener("pointermove", on, { passive: true });
    window.addEventListener("pointerdown", on, { passive: true });
    document.addEventListener("pointerout", out, { passive: true });
    return () => { window.removeEventListener("pointermove", on); window.removeEventListener("pointerdown", on); document.removeEventListener("pointerout", out); };
  }, []);

  // An invite to fly as First Officer skips the first-open screens.
  const [welcomed, setWelcomed] = useState(() => location.hash.startsWith("#/fo") || !needsFirstRun());
  useEffect(() => { const j = () => { joinSeatFromHash(); }; j(); addEventListener("hashchange", j); return () => removeEventListener("hashchange", j); }, []);
  const [screen, ...rest] = route;
  // Which tab the liquid highlight sits under (the last one is "More").
  const [launch, setLaunch] = useState(false);
  useEffect(() => setLaunch(false), [screen]);
  const mobileTabs = NAV.filter((n) => n.mobile);
  const onTab = mobileTabs.findIndex((n) => n.id === (screen || "home"));
  const tabIndex = onTab >= 0 ? onTab : mobileTabs.length;
  const full = screen === "map" || screen === "glance";
  let body: ReactNode;
  switch (screen) {
    case "map": body = <MapScreen />; break;
    case "flight": body = <FlightScreen />; break;
    case "logbook": body = rest[0] ? <FlightDetail id={rest[0]} /> : <Logbook />; break;
    case "review": body = rest[0] ? <FlightDetail id={rest[0]} review /> : <Logbook />; break;
    case "airports": body = rest[0] ? <AirportPage code={rest[0]} /> : <Airports />; break;
    case "settings": body = <SettingsScreen />; break;
    case "account": body = <Account />; break;
    case "support": body = <Support />; break;
    case "updates": body = <UpdatesScreen />; break;
    case "forgot": body = <ForgotPassword />; break;
    case "career": body = <CareerScreen />; break;
    case "challenge": body = <ChallengeScreen />; break;
    case "crews": body = <CrewsScreen />; break;
    case "scratchpad": body = <ScratchpadScreen />; break;
    case "year": body = <YearReviewScreen />; break;
    case "reset": body = <ResetPassword token={rest[0]} />; break;
    case "glance": body = <Glance />; break;
    case "copilot": body = <CopilotScreen />; break;
    case "cockpit": body = <CockpitScreen initial={rest[0]} />; break;
    case "checklists": body = <ChecklistsScreen />; break;
    case "briefing": body = <BriefingScreen />; break;
    case "performance": body = <PerformanceScreen />; break;
    case "approach": body = <ApproachScreen />; break;
    case "tools": body = <ToolsScreen />; break;
    case "remote": body = <RemoteScreen />; break;
    case "charts": body = <ChartsScreen />; break;
    case "weather": body = <WeatherScreen />; break;
    default: body = <Home />;
  }

  if (screen === "overlay") return <Overlay layout={rest[0]} />;
  // Glidepath needs an account (it's how this device finds your PC). Not for the demo, a First Officer's
  // invite, the website's preview, or the password reset pages.
  const exempt = screen === "forgot" || screen === "reset" || location.hash.startsWith("#/fo") || window.self !== window.top || new URLSearchParams(location.search).get("demo") === "1";
  if (!exempt && mode !== "demo" && cloud.status === "ready" && !cloud.active) return (<><Sky /><SignInGate /></>);
  if (!exempt && mode !== "demo" && cloud.status === "loading") return <Sky />;
  if (!welcomed && mode !== "demo") return (<><Sky /><FirstRun onDone={() => setWelcomed(true)} /></>);
  // Run setup again (Settings), or "Set up Glidepath" from the demo's checklist.
  if (screen === "setup") return (<><Sky /><FirstRun startIn="setup" onDone={() => { const demo = !!activeDemo(); stopDemo(); location.hash = "#/home"; if (demo) location.reload(); }} /></>);

  return (
    <>
      <FmsSync />
      <Sky />
      <GlideslopeBanners />
      <FoBanner />
      <Tour />
      <DemoGuide />
      <div className={`shell${screen === "glance" ? " glance" : ""}`}>
        {screen !== "glance" && (
          <nav className="glass side" aria-label="Main">
            <a className="brand" href="#/home" aria-label="Glidepath home"><Mark /><span className="nav-l">Glidepath</span></a>
            <SideClock />
            {NAV.map((n) => (
              <Fragment key={n.id}>
                {SECTION_BEFORE[n.id] && <div className="nav-sec">{SECTION_BEFORE[n.id]}</div>}
                <a className={`nav-a${screen === n.id || (!screen && n.id === "home") ? " on" : ""}`} href={`#/${n.id}`} title={n.label}><span className={`nav-ic ic-${n.id}`}>{n.icon()}</span><span className="nav-l">{n.label}</span></a>
              </Fragment>
            ))}
            <div className="side-foot faint">{mode === "demo" ? "Demo flight: synthetic data" : `Glidepath ${LAUNCH_NAME} · ${APP_VERSION}${statusBridgeV && statusBridgeV !== "demo" ? ` · Bridge ${statusBridgeV}` : ""}`}</div>
          </nav>
        )}
        {screen !== "glance" && (
          <header className="v2-top" aria-label="Glidepath">
            <a className="v2-pill v2-brand" href="#/home" aria-label="Glidepath home"><Mark /><span>Glidepath</span></a>
            <a className="v2-pill v2-search" href="#/airports"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><span>Any airport, any chart</span></a>
            <span className="v2-gap" />
            <SideClock />
            <NightToggle />
            <a className="v2-pill v2-acct" href="#/account" aria-label="Account and profile picture"><Avatar size={44} /></a>
          </header>
        )}
        <main className="main" id="main">
          <BridgeIconTip />
          <UpdateCenter />
          <Celebrate />
          <FirstOfficer />
          <ApproachVoice />
          <CabinChimes />
          <UiSounds />
          <NightCockpit />
          <AirshowSwitch />
          <FlightCompletePrompt />
          <WhatsNew />
          <div key={screen || "home"} className={`page page-enter${full ? " full" : ""}`}><ScreenGuard where={location.hash || "#/home"}><Suspense fallback={<div className="page-wait" aria-busy="true" />}>{body}</Suspense></ScreenGuard></div>
        </main>
      </div>
      {screen !== "glance" && (
        <nav className="glass tabbar" aria-label="Main" style={{ ["--ti" as string]: tabIndex, ["--tn" as string]: mobileTabs.length + 1 } as React.CSSProperties}>
          {NAV.filter((n) => n.mobile).map((n) => (
            <a key={n.id} className={`tab${screen === n.id ? " on" : ""}`} href={`#/${n.id}`}>{n.icon()}{n.label === "Live map" ? "Map" : n.label}</a>
          ))}
          <a className={`tab${["airports", "settings", "glance", "account", "support", "updates", "forgot", "reset", "career", "challenge", "crews", "scratchpad", "year", "cockpit", "weather", "checklists", "performance", "approach", "tools", "copilot"].includes(screen ?? "") ? " on" : ""}`} href="#/settings" onClick={(e) => { e.preventDefault(); setLaunch((v) => !v); }} aria-expanded={launch}>{Icon.more()}More</a>
        </nav>
      )}
      {launch && <Launcher onClose={() => setLaunch(false)} />}
    </>
  );
}

export { store };

const CLOUD = "M0 240 C 60 200 120 210 160 230 C 190 180 270 170 310 215 C 350 190 400 200 430 230 C 470 170 560 160 600 220 C 640 195 700 200 730 232 C 770 180 860 175 900 225 C 940 200 990 205 1020 232 C 1060 190 1140 185 1200 235 L 1200 300 L 0 300 Z";

/** The sky behind the glass follows the flight: apron dusk, climb, high cruise, descent, day or night. */
function FmsSync() { useFmsSync(); return null; }

function Sky() {
  const phase = useApp((st) => st.phase);
  const hasFlight = useApp((st) => !!(st.lastFlight ?? st.flight));
  // Day or night where the aircraft is (or here): from the sun's hour angle, good enough for a sky.
  const lon = useApp((st) => st.frame?.position.lon ?? null);
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const now = new Date();
  const solarH = ((now.getUTCHours() + now.getUTCMinutes() / 60 + (lon ?? -now.getTimezoneOffset() / 4) / 15) % 24 + 24) % 24;
  const day = solarH > 6.3 && solarH < 18.2;
  const sky = !hasFlight ? "ground"
    : phase === "TAKEOFF" || phase === "CLIMB" ? "climb"
    : phase === "CRUISE" ? "cruise"
    : phase === "DESCENT" || phase === "APPROACH" || phase === "LANDING" ? "descent" : "ground";
  return (
    <div className="sky" data-sky={sky} data-day={day ? "day" : "night"} aria-hidden="true">
      <div className="sky-scene">
        <div className="ss-orb o1" /><div className="ss-orb o2" /><div className="ss-orb o3" />
        <div className="ss-sun" />
        <div className="ss-stars" />
        <div className="ss-shoot" />
        <svg className="ss-clouds a" viewBox="0 0 1200 300" preserveAspectRatio="none"><path d={CLOUD} /></svg>
        <svg className="ss-clouds b" viewBox="0 0 1200 300" preserveAspectRatio="none"><path d={CLOUD} /></svg>
      </div>
      <div className="stars" />
      <div className="light a" /><div className="light b" /><div className="light c" />
      <div className="grain" />
    </div>
  );
}
