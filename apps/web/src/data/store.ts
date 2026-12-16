/**
 * App state: one small store, fed by a BridgeClient (live) or a DemoClient
 * (synthetic flight through the real engine). Screens read it with useApp().
 */
import { useSyncExternalStore } from "react";
import type { BridgeStatus, FlightEvent, FlightPhase, FlightPlan, FlightSummary, LandingReport, TelemetryFrame } from "@glidepath/protocol";

export type Mode = "none" | "bridge" | "demo";
export type ConnState = "idle" | "connecting" | "live" | "reconnecting" | "unreachable" | "unauthorised";

export interface TrailPoint { lat: number; lon: number; alt: number; gs: number; t: number }

export interface AppState {
  mode: Mode;
  conn: ConnState;
  connMessage: string | null;
  status: BridgeStatus | null;
  flight: FlightSummary | null;
  /** The flight that just completed: kept on screen until the next one leaves the gate. */
  lastFlight: FlightSummary | null;
  frame: TelemetryFrame | null;
  phase: FlightPhase;
  trail: TrailPoint[];
  events: FlightEvent[];
  landing: LandingReport | null;
  lastFrameAt: number | null;
  demoSpeed: number;
}

/** Base maps. "map" (kept for older saved settings) means: follow the light/dark theme. */
export type MapStyle = "chart" | "satellite" | "map" | "dark" | "light" | "fiord" | "liberty" | "bright";
export const MAP_STYLES: Array<{ id: MapStyle; label: string; hint: string }> = [
  { id: "map", label: "Standard", hint: "Clean street map, light or dark with the app" },
  { id: "satellite", label: "Satellite", hint: "Sharp imagery near airports and cities" },
  { id: "chart", label: "Chart", hint: "Navigation-chart look: black land, blue sea, lat/long grid, online ATC sectors" },
  { id: "dark", label: "Dark", hint: "Night-friendly street map" },
  { id: "fiord", label: "Navy", hint: "Deep blue, calm" },
  { id: "light", label: "Light", hint: "Clean and minimal" },
  { id: "liberty", label: "Colour", hint: "Full-colour street map" },
  { id: "bright", label: "Bright", hint: "Classic OpenStreetMap look" },
];

export interface Settings {
  bridgeUrl: string;
  /** Paired by code through the Glidepath relay (any network): the PC's link id. */
  pcRelay?: string | null;
  /** Second seat: this device joined someone else's flight as their First Officer. */
  foSeat?: boolean;
  token: string;
  simbriefUser: string;
  showVatsim: boolean;
  showIvao: boolean;
  showSayIntentions: boolean;
  showSimTraffic: boolean;
  /** Crewmates on the map while they fly. */
  showCrew: boolean;
  /** Send my position to my crews while I fly. */
  crewShare: boolean;
  /** Airliner cabin chimes at take-off, 10,000 ft, top of descent, landing and the gate. */
  cabinChimes: boolean;
  /** Night cockpit: the screen turns red and dim. */
  nightRed?: boolean;
  /** How much darker night cockpit makes the screen, 0 to 75 (%). */
  nightDim?: number;
  /** Night dim without the red tint (a dark layer over the screen). */
  nightDimOnly?: boolean;
  /** Live map: a calmer map that brings extras in only when they matter (default on). */
  mapFocus?: boolean;
  /** Small sounds when you tap, and chimes at top of descent and touchdown. */
  uiSounds?: boolean;
  /** The airshow flyovers over the cloud background (on unless switched off). */
  airshow?: boolean;
  fuelUnit: "kg" | "lb";
  accent: "glideslope" | "aurora" | "ice";
  theme: "system" | "dark" | "light";
  /** Background behind the glass: a built-in wallpaper, plain, or the person's own photo. */
  wallpaper: "flight" | "aurora" | "sunset" | "ocean" | "dusk" | "forest" | "plain" | "photo";
  /** Speak phase changes, top of descent and approach altitude callouts. */
  voiceCallouts: boolean;
  /** Talking First Officer: a mic button, voice checklists and spoken answers. */
  firstOfficer?: boolean;
  /** Keep listening for "Glidepath, …" without tapping (where the browser allows it). */
  foHandsFree?: boolean;
  /** Like a real FO: he also does standard duties by himself (gear up on positive rate, landing lights at 10,000 ft, after-landing items). */
  foDuties?: boolean;
  /** The copilot's voice: a recorded first officer (see data/voicePack) or "device" for this device's own voice. */
  copilotVoice?: string;
  /** Interphone sound: his voice comes through the headset, band-limited with a soft hiss and key clicks. */
  interphone?: boolean;
  reduceTransparency: boolean;
  /** How much Liquid Glass: 0 (frosted, solid) to 100 (crystal clear). */
  glassLevel: number;
  /** Base map: satellite imagery, or a street map that follows the light/dark theme. */
  mapStyle: MapStyle;
  map3d: boolean;
  /** Glideslope banners at each stage of the flight. */
  flightMessages: boolean;
  /** Stable-approach check at 1000 ft and 500 ft. */
  approachCoach: boolean;
  /** Messages when the aircraft lights are switched, plus light reminders. */
  lightMessages: boolean;
  /** Also show Glideslope messages as system notifications (when the app is in the background). */
  systemNotifications: boolean;
  atcAlerts: boolean;
  showAtc: boolean;
  showRadar: boolean;
  showMetars: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  bridgeUrl: "", token: "", simbriefUser: "", showVatsim: true, showIvao: false, showSayIntentions: false, showSimTraffic: true, showCrew: true, crewShare: true, cabinChimes: false, fuelUnit: "kg", accent: "glideslope", theme: "system", wallpaper: "flight", voiceCallouts: false, reduceTransparency: false, glassLevel: 95, mapStyle: "map", map3d: false, flightMessages: true, approachCoach: true, systemNotifications: false, atcAlerts: true, lightMessages: true, showAtc: true, showRadar: false, showMetars: false,
};

const initial: AppState = {
  mode: "none", conn: "idle", connMessage: null, status: null, flight: null, lastFlight: null, frame: null, phase: "PREFLIGHT",
  trail: [], events: [], landing: null, lastFrameAt: null, demoSpeed: 30,
};

type Listener = () => void;
let state: AppState = initial;
const listeners = new Set<Listener>();

export const store = {
  get: () => state,
  set(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
    const p = typeof patch === "function" ? patch(state) : patch;
    state = { ...state, ...p };
    listeners.forEach((l) => l());
  },
  reset(mode: Mode) {
    state = { ...initial, mode, demoSpeed: state.demoSpeed };
    listeners.forEach((l) => l());
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()), () => select(initial));
}

/* ---------------- settings (localStorage, guarded) ---------------- */

let settings: Settings = DEFAULT_SETTINGS;
const settingsListeners = new Set<Listener>();
try {
  const raw = localStorage.getItem("glidepath.settings");
  if (raw) settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  // 0.6.1: the new Standard street map becomes everyone's default once.
  if (localStorage.getItem("glidepath.mapV") !== "2") {
    settings = { ...settings, mapStyle: "map" };
    localStorage.setItem("glidepath.mapV", "2");
    localStorage.setItem("glidepath.settings", JSON.stringify(settings));
  }
} catch {
  /* private mode or storage disabled: defaults */
}

const localChangeListeners = new Set<(patch: Partial<Settings>) => void>();
export const settingsStore = {
  get: () => settings,
  /** `remote`: the change came from another device (don't send it back). */
  set(patch: Partial<Settings>, opts?: { remote?: boolean }) {
    settings = { ...settings, ...patch };
    try {
      localStorage.setItem("glidepath.settings", JSON.stringify(settings));
    } catch {
      /* ignore */
    }
    settingsListeners.forEach((l) => l());
    if (!opts?.remote) localChangeListeners.forEach((l) => l(patch));
  },
  subscribe(l: Listener) {
    settingsListeners.add(l);
    return () => settingsListeners.delete(l);
  },
  /** Changes made on this device (for syncing to the pilot's other devices). */
  onLocalChange(l: (patch: Partial<Settings>) => void) {
    localChangeListeners.add(l);
    return () => localChangeListeners.delete(l);
  },
};
// Another Glidepath tab or window on this device changed a setting: show it here straight away.
try {
  window.addEventListener("storage", (e) => {
    if (e.key !== "glidepath.settings" || !e.newValue) return;
    try { settings = { ...DEFAULT_SETTINGS, ...JSON.parse(e.newValue) }; settingsListeners.forEach((l) => l()); } catch { /* ignore a half-written value */ }
  });
} catch { /* no window (tests) */ }

export function useSettings(): Settings {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => DEFAULT_SETTINGS);
}

/* ---------------- helpers shared by both clients ---------------- */

/** Append a frame to the trail when it has moved enough (keeps long-hauls light). */
export function pushTrail(trail: TrailPoint[], f: TelemetryFrame): TrailPoint[] {
  const last = trail[trail.length - 1];
  const p = { lat: f.position.lat, lon: f.position.lon, alt: f.position.altMslFt ?? 0, gs: f.speed.gsKt ?? 0, t: f.t };
  if (last) {
    const moved = Math.abs(last.lat - p.lat) + Math.abs(last.lon - p.lon);
    if (moved < 0.0008 && Math.abs(last.alt - p.alt) < 150 && p.t - last.t < 30_000) return trail;
  }
  const next = trail.length > 20000 ? trail.filter((_, i) => i % 2 === 0) : trail.slice();
  next.push(p);
  return next;
}

export function framesToTrail(frames: TelemetryFrame[]): TrailPoint[] {
  let t: TrailPoint[] = [];
  for (const f of frames) t = pushTrail(t, f);
  return t;
}

/* ---- The flight's path, kept on this device so reopening the app shows it at once ---- */
const TRAIL_KEY = "glidepath.trail";
export function loadSavedTrail(flightId: string): TrailPoint[] {
  try {
    const v = JSON.parse(localStorage.getItem(TRAIL_KEY) ?? "null") as { id: string; p: number[][] } | null;
    return v?.id === flightId ? v.p.map(([t, lat, lon, alt, gs]) => ({ t: t!, lat: lat!, lon: lon!, alt: alt!, gs: gs! })) : [];
  } catch { return []; }
}
let savedAt = 0;
function saveTrail(s: AppState): void {
  if (s.mode !== "bridge" || !s.flight || s.trail.length < 2 || Date.now() - savedAt < 15_000) return;
  savedAt = Date.now();
  try {
    const p = s.trail.length > 6000 ? s.trail.filter((_, i, a) => i % Math.ceil(a.length / 6000) === 0 || i === a.length - 1) : s.trail;
    localStorage.setItem(TRAIL_KEY, JSON.stringify({ id: s.flight.id, p: p.map((x) => [x.t, Math.round(x.lat * 1e5) / 1e5, Math.round(x.lon * 1e5) / 1e5, Math.round(x.alt), Math.round(x.gs)]) }));
  } catch { /* storage full or private mode: the Bridge still has it */ }
}
store.subscribe(() => saveTrail(store.get()));

export type { FlightPlan };
