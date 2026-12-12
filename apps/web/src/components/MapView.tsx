/**
 * Map: MapLibre GL (open source), no API keys.
 *  - Satellite: Esri World Imagery (sub-metre over most airports and cities)
 *    from zoom 9, over Sentinel-2 cloudless by EOX for the whole globe, with
 *    OpenFreeMap roads, labels and airport markings drawn over it (hybrid).
 *    Esri allows free use in non-commercial apps with attribution.
 *  - Standard: Glidepath's own street map (streetStyle.ts) on OpenFreeMap tiles,
 *    light or dark with the app. OpenFreeMap's stock styles are also offered.
 *  - Offline: bundled Natural Earth coastlines if neither can load.
 *  Own aircraft and airport labels are HTML markers, so they never depend on remote fonts.
 */
import type { RunwayLine } from "./FlightSetup";
import { useChoice } from "./Procedures";
import { useEffect, useRef, useState } from "react";
import { holdShape, type Hold } from "../data/hold";
import { planeExtrusion, planeScale } from "./plane3d";
import { simLayoutGeo } from "./simLayout";
import type { AirportLayout } from "./TaxiChart";
import maplibregl, { type GeoJSONSource, type Map as MLMap, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FlightPlan } from "@glidepath/protocol";
import type { TrailPoint } from "../data/store";
import { useSettings } from "../data/store";
import type { NetworkController, NetworkPilot } from "../data/external";
import type { MetarDot, PlacedController } from "../data/networks";
import { onlineFirs } from "../data/firs";

import { OFM, OFM_ATTR, streetStyle } from "./streetStyle";
const DEM_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const DEM_ATTR = 'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">AWS Terrain Tiles</a> (Mapzen, USGS, others)';
const ESRI_ATTR = 'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const S2_ATTR = '<a href="https://s2maps.eu" target="_blank">Sentinel-2 cloudless</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)';

function satelliteStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      s2: { type: "raster", tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg"], tileSize: 256, maxzoom: 14, attribution: S2_ATTR },
      esri: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, minzoom: 9, maxzoom: 18, attribution: ESRI_ATTR },
      omt: { type: "vector", url: `${OFM}/planet`, attribution: OFM_ATTR },
      land: { type: "geojson", data: "data/land.geojson" },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#0a1830" } },
      { id: "land-under", type: "fill", source: "land", paint: { "fill-color": "#22301f" } },
      { id: "s2", type: "raster", source: "s2", paint: { "raster-saturation": 0.05, "raster-contrast": 0.06, "raster-brightness-max": 0.97, "raster-fade-duration": 250 } },
      // Sharp imagery from zoom 9, faded in so the switch isn't visible.
      { id: "esri", type: "raster", source: "esri", minzoom: 9, paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0, 10.5, 1], "raster-saturation": 0.08, "raster-contrast": 0.08, "raster-brightness-max": 1, "raster-fade-duration": 200, "raster-resampling": "linear" } },
      // Hybrid: main roads, faint, so the photo stays the star.
      { id: "road-major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "rgba(255,214,120,0.55)", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 12, 1.4, 16, 3] } },
      { id: "road-name", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 13, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
        layout: { "symbol-placement": "line", "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11.5 },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.75)", "text-halo-width": 1.4 } },
      { id: "boundary", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["<=", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "rgba(255,255,255,0.35)", "line-width": 0.9 } },
      { id: "place-city", type: "symbol", source: "omt", "source-layer": "place", minzoom: 3, filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 4, 10.5, 10, 14], "text-letter-spacing": 0.02 },
        paint: { "text-color": "rgba(255,255,255,0.92)", "text-halo-color": "rgba(0,0,0,0.65)", "text-halo-width": 1.4, "text-halo-blur": 0.6 } },
      { id: "place-country", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 6, filter: ["==", ["get", "class"], "country"],
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-transform": "uppercase", "text-letter-spacing": 0.15 },
        paint: { "text-color": "rgba(255,255,255,0.7)", "text-halo-color": "rgba(0,0,0,0.6)", "text-halo-width": 1.2 } },
    ],
  };
}

/** Lat/long grid every degree, with labels, for the Chart map. */
function graticule() {
  const f: Array<{ type: "Feature"; properties: Record<string, string>; geometry: { type: "LineString"; coordinates: number[][] } }> = [];
  for (let lat = -80; lat <= 80; lat++) f.push({ type: "Feature", properties: { label: `${lat >= 0 ? "N" : "S"}${Math.abs(lat)}°` }, geometry: { type: "LineString", coordinates: Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]) } });
  for (let lon = -180; lon < 180; lon++) f.push({ type: "Feature", properties: { label: `${lon >= 0 ? "E" : "W"}${String(Math.abs(lon)).padStart(3, "0")}°` }, geometry: { type: "LineString", coordinates: Array.from({ length: 33 }, (_, i) => [lon, -80 + i * 5]) } });
  return { type: "FeatureCollection" as const, features: f };
}

/** Chart: the look of a navigation chart. Black land, deep blue sea, a lat/long grid, airports in cyan. */
function chartStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: { omt: { type: "vector", url: `${OFM}/planet`, attribution: OFM_ATTR }, grid: { type: "geojson", data: graticule() } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#03060c" } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": "#0b3466" } },
      { id: "urban", type: "fill", source: "omt", "source-layer": "landuse", minzoom: 6, filter: ["in", ["get", "class"], ["literal", ["residential", "commercial", "industrial"]]], paint: { "fill-color": "#4d4816", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.35, 11, 0.55] } },
      { id: "coast", type: "line", source: "omt", "source-layer": "water", paint: { "line-color": "#1d5c9e", "line-width": 0.8 } },
      { id: "grid", type: "line", source: "grid", paint: { "line-color": "#7fe0b8", "line-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.08, 6, 0.22], "line-width": 0.8 } },
      { id: "grid-label", type: "symbol", source: "grid", minzoom: 5, layout: { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 10 }, paint: { "text-color": "#7fe0b8", "text-opacity": 0.6 } },
      { id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["<=", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#8a96ad", "line-width": 1, "line-dasharray": [4, 3], "line-opacity": 0.8 } },
      { id: "place", type: "symbol", source: "omt", "source-layer": "place", minzoom: 5, filter: ["in", ["get", "class"], ["literal", ["city", "town"]]], layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11 }, paint: { "text-color": "#d7dce6", "text-halo-color": "#000", "text-halo-width": 1 } },
      { id: "country", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 6, filter: ["==", ["get", "class"], "country"], layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12 }, paint: { "text-color": "#a3acbf", "text-halo-color": "#000", "text-halo-width": 1 } },
      { id: "apt", type: "circle", source: "omt", "source-layer": "aerodrome_label", minzoom: 5, filter: ["has", "icao"], paint: { "circle-radius": 4, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#4FB3FF", "circle-stroke-width": 1.6 } },
      { id: "apt-label", type: "symbol", source: "omt", "source-layer": "aerodrome_label", minzoom: 5, filter: ["has", "icao"], layout: { "text-field": ["get", "icao"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top" }, paint: { "text-color": "#4FB3FF", "text-halo-color": "#000", "text-halo-width": 1 } },
    ],
  };
}

/** Bundled coastlines only: used when nothing remote can load. */
const OFFLINE: StyleSpecification = {
  version: 8,
  sources: { land: { type: "geojson", data: "data/land.geojson" }, borders: { type: "geojson", data: "data/borders.geojson", attribution: "Natural Earth" } },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#06102a" } },
    { id: "land-glow", type: "line", source: "land", paint: { "line-color": "#2f6bff", "line-width": 6, "line-opacity": 0.18, "line-blur": 5 } },
    { id: "land", type: "fill", source: "land", paint: { "fill-color": "#1a2d5a" } },
    { id: "land-edge", type: "line", source: "land", paint: { "line-color": "#5b84d6", "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.6, 8, 1.4], "line-opacity": 0.8 } },
    { id: "borders", type: "line", source: "borders", paint: { "line-color": "#6f8fd0", "line-width": 0.9, "line-opacity": 0.55, "line-dasharray": [3, 2] } },
  ],
};

type Kind = "chart" | "satellite" | "std-light" | "std-dark" | "dark" | "light" | "fiord" | "liberty" | "bright" | "offline";
const LIGHT_KINDS: Kind[] = ["std-light", "light", "liberty", "bright"];
function styleFor(k: Kind): StyleSpecification | string {
  if (k === "satellite") return satelliteStyle();
  if (k === "chart") return chartStyle();
  if (k === "offline") return OFFLINE;
  if (k === "std-light" || k === "std-dark") return streetStyle(k === "std-light" ? "light" : "dark");
  return `${OFM}/styles/${k === "light" ? "positron" : k}`;
}
function themeNow(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** A clean, smooth line through a recorded track: drop jitter, then round the corners (Chaikin). */
export function smoothTrack(pts: number[][], passes = 3): number[][] {
  if (pts.length < 3) return pts;
  const keep: number[][] = [pts[0]!];
  for (const q of pts.slice(1)) { const l = keep[keep.length - 1]!; const d = Math.hypot((q[0]! - l[0]!) * Math.cos((q[1]! * Math.PI) / 180), q[1]! - l[1]!) * 60; if (d > 0.6) keep.push(q); }
  const last = pts[pts.length - 1]!; if (keep[keep.length - 1] !== last) keep.push(last);
  let out = keep;
  for (let k = 0; k < passes && out.length > 2; k++) {
    const n: number[][] = [out[0]!];
    for (let i = 0; i < out.length - 1; i++) { const a = out[i]!, b = out[i + 1]!; n.push([a[0]! * 0.75 + b[0]! * 0.25, a[1]! * 0.75 + b[1]! * 0.25], [a[0]! * 0.25 + b[0]! * 0.75, a[1]! * 0.25 + b[1]! * 0.75]); }
    n.push(out[out.length - 1]!); out = n;
  }
  return out;
}

export interface MapViewProps {
  trail: TrailPoint[];
  plan?: FlightPlan | null;
  aircraft?: { lat: number; lon: number; hdg: number; alt?: number | null; pitch?: number | null; bank?: number | null } | null;
  airports?: Array<{ code: string; lat: number; lon: number; role: "dep" | "arr" }>;
  traffic?: NetworkPilot[];
  /** Airports busy on the live networks right now (filed arrivals + departures). */
  busy?: Array<{ icao: string; lat: number; lon: number; n: number }>;
  /** Air traffic controllers with a position, per network. */
  atc?: PlacedController[];
  /** Weather stations, coloured by flight category. */
  metars?: MetarDot[];
  /** RainViewer radar tile URL template, or null for off. */
  radarTiles?: string | null;
  /** Every controller online (with or without a position), for drawing centre sectors. */
  centres?: NetworkController[];
  /** Animated radar: every frame is loaded once and shown by index. */
  radarFrames?: Array<{ tiles: string; time: number }> | null;
  radarIndex?: number;
  /** How strongly the radar shows (0..1). */
  radarOpacity?: number;
  onSelectAtc?: (c: PlacedController | null) => void;
  onSelectMetar?: (m: MetarDot | null) => void;
  /** Visible area after each move: [west, south, east, north]. */
  onView?: (bbox: [number, number, number, number], zoom: number) => void;
  follow?: boolean;
  /** Where to start when there's no aircraft (an airport page, say). */
  center?: [number, number];
  /** Move the camera here (change `key` to move again). */
  flyTo?: { lon: number; lat: number; zoom: number; key: number } | null;
  /** Change this to fit the whole route (and your aircraft) on screen. */
  fitRoute?: number;
  zoom?: number;
  /** Tilted chase view with 3D terrain. */
  threeD?: boolean;
  /** Lighter 3D for small previews: no terrain. */
  lite?: boolean;
  /** Gates and stands near the aircraft (from OpenStreetMap, via the Bridge). */
  stands?: Array<{ ref: string; kind: "gate" | "stand"; lat: number; lon: number }>;
  /** The sim's own layout of the airport you're at (taxi paths, stands, holds), drawn over the map. */
  simLayout?: AirportLayout | null;
  /** Your taxi route (picked on the taxi chart), [lat, lon] points from the aircraft. */
  taxiLine?: Array<[number, number]> | null;
  /** Height above ground and on-ground state, for the chase camera. */
  agl?: number | null;
  /** 3D view: camera angle around the aircraft in degrees (0 behind, 90 from its side, 180 in front). */
  chaseOffset?: number;
  onGround?: boolean;
  onSelectTraffic?: (p: NetworkPilot | null) => void;
  onUserMove?: () => void;
  interactive?: boolean;
  /** Past flights as lines ([lon, lat] points each), for "everywhere you've flown". */
  history?: Array<Array<[number, number]>>;
  /** The other aircraft you tapped: where it has been, the guessed start of its flight, and the way to its destination. */
  selTrack?: { key: string; flown: number[][]; before: number[][]; ahead: number[][]; at: [number, number] } | null;
  /** Holding patterns the pilot placed. */
  holds?: Hold[];
  /** A plan waypoint was tapped (index into plan.fixes). */
  onSelectFix?: (index: number) => void;
  /** Index of the plan waypoint you're flying to, for the active leg. */
  nextFix?: number | null;
  /** Runway final approach courses and take-off directions (flight setup). */
  runwayLines?: RunwayLine[];
  /** Fit these bounds into the part of the map not covered by the side panel (change `key` to fit again). */
  fitBox?: { box: [number, number, number, number]; key: number } | null;
}

/** A rounded label box, stretched around text (approach names on the map, like a chart app). */
function labelBox(light: boolean): ImageData {
  const W = 64, H = 40, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 9);
  g.fillStyle = light ? "rgba(255,240,234,.97)" : "rgba(30,12,6,.93)"; g.fill();
  g.lineWidth = 3; g.strokeStyle = light ? "#E0482A" : "#FF6A3D"; g.stroke();
  return g.getImageData(0, 0, W, H);
}

/** Close a map without forcing its WebGL context shut (the slowest part of closing, on iPad most of all);
 *  the browser frees the context with the canvas. */
/** iPad and phones: maps redraw at most ~20 times a second while following the aircraft (smooth enough
 *  for a moving map, a third of the work); a mouse-driven screen keeps full rate. */
const COARSE = typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;
const MIN_FRAME = COARSE ? 50 : 0;

function freeMap(m: maplibregl.Map): void {
  try {
    const gl = (m as unknown as { painter?: { context?: { gl?: WebGLRenderingContext } } }).painter?.context?.gl;
    if (gl) { const get = gl.getExtension.bind(gl); (gl as unknown as { getExtension: (n: string) => unknown }).getExtension = (n: string) => (n === "WEBGL_lose_context" ? null : get(n)); }
  } catch { /* engine internals changed: close it the normal way */ }
  try { m.remove(); } catch { /* already gone */ }
}

export function MapView({ trail, plan, aircraft, airports = [], traffic = [], busy = [], atc = [], metars = [], radarTiles = null, centres = [], radarFrames = null, radarIndex = 0, radarOpacity = 0.7, onSelectAtc, onSelectMetar, onView, follow, center, zoom: startZoom, threeD = false, lite = false, stands = [], simLayout = null, taxiLine = null, chaseOffset = 0, agl = null, onGround = false, onSelectTraffic, onUserMove, interactive = true, history, selTrack, flyTo, holds = [], onSelectFix, nextFix = null, fitRoute = 0, runwayLines = [], fitBox = null }: MapViewProps) {
  // Your SID/STAR picks: the plan's line shows only while it's the one you're flying.
  const pick = useChoice(plan?.origin.icao ?? null, plan?.destination.icao ?? null);
  const showSid = !!plan?.sid && (pick.sid === undefined || pick.sid === plan.sid);
  const showStar = !!plan?.star && (pick.star === undefined || pick.star === plan.star);
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const acMarker = useRef<maplibregl.Marker | null>(null);
  const aptMarkers = useRef<maplibregl.Marker[]>([]);
  const atcMarkers = useRef<maplibregl.Marker[]>([]);
  const acAnim = useRef<{ t0: number; end: number; at: (t: number) => [number, number, number] } | null>(null);
  const acRaf = useRef(0);
  const acDraw = useRef(0);
  const fitted = useRef(false);
  const [tilesOk, setTilesOk] = useState(true);
  const [trailShown, setTrailShown] = useState(false);
  const { mapStyle } = useSettings();
  const [theme, setTheme] = useState(themeNow);
  const kindRef = useRef<Kind>("satellite");
  const data = useRef<{ route: number[][]; trail: number[][]; traffic: unknown; stands: unknown; atc: unknown; metars: unknown; radar: string | null; fixes: unknown; firs?: unknown; history: number[][][]; trailGradient: unknown; procs?: unknown; busy?: unknown }>({ trailGradient: altGradient([]), history: [], route: [], trail: [], traffic: empty(), stands: empty(), atc: empty(), metars: empty(), radar: null, fixes: empty() });
  const autoTilted = useRef(false);
  const simLayoutRef = useRef(simLayout);
  simLayoutRef.current = simLayout;
  const taxiLineRef = useRef(taxiLine);
  taxiLineRef.current = taxiLine;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const trafficRef = useRef(traffic);
  trafficRef.current = traffic;
  const threeDRef = useRef(threeD);
  threeDRef.current = threeD;
  const glideRaf = useRef(0);
  /** Where the aircraft marker was last drawn (to skip moves too small to see). */
  const acLast = useRef<[number, number, number] | null>(null);
  /** Whether the 3D model is on the map now. */
  const shown3d = useRef(false);
  const groundZoomed = useRef(false);
  const zoomGoal = useRef<number | null>(null);
  /** Smooth camera move drawn frame by frame. MapLibre's own easeTo can leave
   *  the 3D terrain camera stale at high zoom and draw a blank map, jumpTo can't. */
  const glide = (m: MLMap, to: { center: [number, number]; zoom: number; pitch: number; bearing: number; top: number }, ms: number) => {
    cancelAnimationFrame(glideRaf.current);
    const c0 = m.getCenter(), z0 = m.getZoom(), p0 = m.getPitch(), b0 = m.getBearing(), t0 = m.getPadding().top ?? 0;
    const db = ((to.bearing - b0 + 540) % 360) - 180;
    const start = performance.now();
    // Only redraw when the view would visibly move (half a pixel or more): at cruise the plane crosses a
    // pixel or two a second, and redrawing the whole map (and the glass over it) 60 times for that is wasted work.
    let last = { lng: c0.lng, lat: c0.lat, z: z0, p: p0, b: b0, t: t0 }, lastDraw = 0;
    const step = () => {
      if (map.current !== m) return;
      const k = Math.min(1, (performance.now() - start) / ms);
      const e = k < 1 ? 1 - Math.pow(1 - k, 2) : 1;
      const n = { lng: c0.lng + (to.center[0] - c0.lng) * e, lat: c0.lat + (to.center[1] - c0.lat) * e, z: z0 + (to.zoom - z0) * e, p: p0 + (to.pitch - p0) * e, b: b0 + db * e, t: t0 + (to.top - t0) * e };
      let px = Infinity;
      try {
        const a = m.project([last.lng, last.lat]), b = m.project([n.lng, n.lat]);
        px = Math.hypot(b.x - a.x, b.y - a.y) + Math.abs(n.z - last.z) * 400 + (Math.abs(n.b - last.b) + Math.abs(n.p - last.p)) * 6 + Math.abs(n.t - last.t);
      } catch { /* not ready: just draw */ }
      if (k >= 1 || (px >= 0.5 && performance.now() - lastDraw >= MIN_FRAME)) {
        lastDraw = performance.now();
        m.jumpTo({ center: [n.lng, n.lat], zoom: n.z, pitch: n.p, bearing: n.b, padding: { top: n.t, bottom: 0, left: 0, right: 0 } });
        last = n;
      }
      if (k < 1) glideRaf.current = requestAnimationFrame(step);
    };
    step();
  };
  const handlers = useRef({ onSelectTraffic, onUserMove, onSelectAtc, onSelectMetar, onView, onSelectFix });
  handlers.current = { onSelectTraffic, onUserMove, onSelectAtc, onSelectMetar, onView, onSelectFix };

  // Follow the app's light/dark theme.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !flyTo) return;
    cancelAnimationFrame(glideRaf.current); zoomGoal.current = null;
    m.flyTo({ center: [flyTo.lon, flyTo.lat], zoom: flyTo.zoom, speed: 1.6, essential: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTo?.key, ready]);
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme(themeNow()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  const wanted: Kind = !tilesOk ? "offline" : mapStyle === "map" ? (theme === "light" ? "std-light" : "std-dark") : (mapStyle as Kind);

  const addOverlays = (m: MLMap) => {
    for (const [net, col] of Object.entries(NET_COLOR)) if (!m.hasImage(`traffic-${net}`)) m.addImage(`traffic-${net}`, trafficIcon(col), { pixelRatio: 2.4 });
    if (m.getSource("trail")) return;
    addAirportLayers(m, kindRef.current);
    m.addSource("stands", { type: "geojson", data: data.current.stands as ReturnType<typeof empty> });
    m.addLayer({ id: "stands", type: "circle", source: "stands", minzoom: 14, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 2.5, 18, 6], "circle-color": "#64D2FF", "circle-stroke-color": "rgba(0,0,0,.6)", "circle-stroke-width": 1 } });
    m.addLayer({ id: "stands-label", type: "symbol", source: "stands", minzoom: 15, layout: { "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 15, 10, 18, 14], "text-offset": [0, 1.1], "text-allow-overlap": false }, paint: { "text-color": "#E8F6FF", "text-halo-color": "rgba(0,20,40,.85)", "text-halo-width": 1.6 } });
    m.addSource("sel-before", { type: "geojson", data: line([]) });
    m.addSource("sel-flown", { type: "geojson", data: line([]) });
    m.addSource("sel-ahead", { type: "geojson", data: line([]) });
    m.addSource("sel-at", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    m.addSource("history", { type: "geojson", data: multi(data.current.history) });
    m.addLayer({ id: "history-glow", type: "line", source: "history", layout: { "line-cap": "round" }, paint: { "line-color": "#64D2FF", "line-width": 6, "line-opacity": 0.18, "line-blur": 3 } });
    m.addLayer({ id: "history", type: "line", source: "history", layout: { "line-cap": "round" }, paint: { "line-color": "#64D2FF", "line-width": 1.8, "line-opacity": 0.85 } });
    m.addSource("route", { type: "geojson", data: line(data.current.route) });
    m.addSource("trail", { type: "geojson", data: line(data.current.trail), lineMetrics: true });
    m.addSource("traffic", { type: "geojson", data: data.current.traffic as ReturnType<typeof empty> });
    const light = LIGHT_KINDS.includes(kindRef.current);
    m.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round" }, paint: { "line-color": light ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.35)", "line-width": 4.5 } });
    m.addSource("fixes", { type: "geojson", data: data.current.fixes as ReturnType<typeof empty> });
    m.addSource("holds", { type: "geojson", data: empty() });
    m.addLayer({ id: "holds-casing", type: "line", source: "holds", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-join": "round" }, paint: { "line-color": light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.5)", "line-width": 5 } });
    m.addLayer({ id: "holds", type: "line", source: "holds", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-join": "round" }, paint: { "line-color": "#64D2FF", "line-width": 2.6 } });
    m.addLayer({ id: "holds-label", type: "symbol", source: "holds", filter: ["==", ["geometry-type"], "Point"], minzoom: 6, layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-anchor": "center" }, paint: { "text-color": "#9BE6FF", "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(5,8,14,.9)", "text-halo-width": 1.6 } });
    m.addSource("active-leg", { type: "geojson", data: line([]) });
    m.addLayer({ id: "active-leg", type: "line", source: "active-leg", layout: { "line-cap": "round" }, paint: { "line-color": "#FF4FD8", "line-width": 4, "line-opacity": 0.9 } });
    m.addLayer({ id: "fixes", type: "circle", source: "fixes", minzoom: 4.5, filter: ["!", ["get", "vnav"]], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4.5, 2.2, 9, 4], "circle-color": light ? "#fff" : "#1B1030", "circle-stroke-color": "#E05CFF", "circle-stroke-width": 1.6 } });
    m.addLayer({ id: "fixes-vnav", type: "circle", source: "fixes", minzoom: 4.5, filter: ["get", "vnav"], paint: { "circle-radius": 4.5, "circle-color": "#FFD60A", "circle-stroke-color": light ? "#fff" : "#000", "circle-stroke-width": 1.4 } });
    m.addLayer({ id: "fixes-label", type: "symbol", source: "fixes", minzoom: 5.5, layout: { "text-field": ["format", ["get", "ident"], {}, ["get", "altLabel"], { "font-scale": 0.86 }], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "text-offset": [0, 0.95], "text-anchor": "top", "text-letter-spacing": 0.04 }, paint: { "text-color": light ? "#9B2FC2" : "#F0A6FF", "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(10,6,20,.85)", "text-halo-width": 1.4 } });
    m.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round" }, paint: { "line-color": "#E05CFF", "line-width": 2.6, "line-opacity": 0.95 } });
    // The plan's SID (green) and STAR (orange), from SimBrief's waypoints, with their names along the line.
    m.addSource("procs", { type: "geojson", data: (data.current.procs ?? empty()) as ReturnType<typeof empty> });
    m.addSource("rwlines", { type: "geojson", data: empty() });
    if (!m.hasImage("gp-box")) m.addImage("gp-box", labelBox(light), { pixelRatio: 2, stretchX: [[12, 52]], stretchY: [[12, 28]], content: [8, 6, 56, 34] });
    const isLine = ["==", ["geometry-type"], "LineString"] as never;
    m.addLayer({ id: "rwlines-casing", type: "line", source: "rwlines", filter: isLine, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.55)", "line-width": ["match", ["get", "state"], "hot", 9.5, "set", 7.5, "dim", 4.5, 5.5], "line-opacity": ["match", ["get", "state"], "dim", 0.6, 1] } });
    // SIDs green, STARs purple, approaches orange; options you're not pointing at turn grey.
    m.addLayer({ id: "rwlines", type: "line", source: "rwlines", filter: isLine, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["case", ["==", ["get", "state"], "dim"], light ? "#9097A3" : "#5E6672", ["match", ["get", "kind"], "dep", "#34C759", "arr", light ? "#9B4DDB" : "#C08AFF", light ? "#E0482A" : "#FF6A3D"]], "line-width": ["match", ["get", "state"], "hot", 6, "set", 4.4, "dim", 2.6, 3.2], "line-opacity": ["match", ["get", "state"], "preview", 0.7, "dim", 0.55, 1] } });
    m.addLayer({ id: "rwlines-label", type: "symbol", source: "rwlines", filter: ["all", isLine, ["!=", ["get", "lineLabel"], ""]] as never, minzoom: 7.5, layout: { "symbol-placement": "line-center", "text-field": ["get", "lineLabel"], "text-font": ["Noto Sans Bold"], "text-size": ["match", ["get", "state"], "hot", 13, 11.5], "text-allow-overlap": false }, paint: { "text-color": ["case", ["==", ["get", "state"], "dim"], light ? "#6B7280" : "#9AA3AF", ["match", ["get", "kind"], "dep", light ? "#127A33" : "#7CF29A", "arr", light ? "#5B1F94" : "#D9B8FF", light ? "#8A2A10" : "#FFB59C"]], "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(5,8,14,.9)", "text-halo-width": 1.8 } });
    m.addLayer({ id: "rwfix", type: "circle", source: "rwlines", filter: ["==", ["get", "pt"], "fix"], paint: { "circle-radius": 4.2, "circle-color": light ? "#fff" : "#1E0C06", "circle-stroke-color": ["match", ["get", "kind"], "dep", "#34C759", "arr", light ? "#9B4DDB" : "#C08AFF", light ? "#E0482A" : "#FF6A3D"], "circle-stroke-width": 2 } });
    m.addLayer({ id: "rwfix-label", type: "symbol", source: "rwlines", filter: ["==", ["get", "pt"], "fix"], minzoom: 8, layout: { "text-field": ["format", ["get", "ident"], {}, ["get", "alt"], { "font-scale": 0.85 }], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 0.95], "text-anchor": "top", "text-allow-overlap": false }, paint: { "text-color": light ? "#7A2410" : "#FFD3C2", "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(5,8,14,.9)", "text-halo-width": 1.6 } });
    m.addLayer({ id: "rwbox", type: "symbol", source: "rwlines", filter: ["==", ["get", "pt"], "box"], minzoom: 7, layout: { "icon-image": "gp-box", "icon-text-fit": "both", "icon-text-fit-padding": [3, 7, 3, 7], "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": ["match", ["get", "state"], "hot", 13, 11.5], "text-anchor": "bottom", "text-offset": [0, -0.6], "icon-anchor": "bottom", "symbol-sort-key": ["match", ["get", "state"], "hot", 0, "set", 1, "dim", 3, 2], "text-allow-overlap": false, "icon-allow-overlap": false }, paint: { "text-color": ["case", ["==", ["get", "state"], "dim"], light ? "#6B7280" : "#9AA3AF", ["match", ["get", "kind"], "dep", light ? "#0F6B2C" : "#B4F5C6", "arr", light ? "#5B1F94" : "#E2CCFF", light ? "#7A2410" : "#FFC9B5"]], "icon-opacity": ["match", ["get", "state"], "preview", 0.88, "dim", 0.6, 1], "text-opacity": ["match", ["get", "state"], "preview", 0.9, "dim", 0.7, 1] } });
    m.addLayer({ id: "procs-casing", type: "line", source: "procs", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.5)", "line-width": 6.5 } });
    m.addLayer({ id: "procs", type: "line", source: "procs", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["match", ["get", "kind"], "sid", "#34C759", "#FF9F0A"], "line-width": 3.6, "line-opacity": 0.95 } });
    m.addLayer({ id: "procs-label", type: "symbol", source: "procs", minzoom: 6, layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-letter-spacing": 0.06, "symbol-spacing": 320 }, paint: { "text-color": ["match", ["get", "kind"], "sid", "#7CF29A", "#FFC266"], "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(5,8,14,.9)", "text-halo-width": 1.8 } });
    // The trail, coloured by altitude along its length (like flight trackers), with a matching soft glow.
    m.addLayer({ id: "trail-casing", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.55)", "line-width": 6.2 } });
    m.addLayer({ id: "trail-glow", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-gradient": data.current.trailGradient as never, "line-width": 11, "line-opacity": light ? 0.35 : 0.42, "line-blur": 6 } });
    m.addLayer({ id: "trail", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-width": 3.8, "line-gradient": data.current.trailGradient as never } });
    // Weather radar under everything we draw.
    if (data.current.radar) addRadar(m, data.current.radar);
    m.addSource("metars", { type: "geojson", data: data.current.metars as ReturnType<typeof empty> });
    m.addLayer({ id: "metars", type: "circle", source: "metars", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3, 9, 7], "circle-color": ["match", ["get", "cat"], "VFR", "#30D158", "MVFR", "#0A84FF", "IFR", "#FF453A", "LIFR", "#BF5AF2", "#8E8E93"], "circle-stroke-color": light ? "#fff" : "rgba(0,0,0,.65)", "circle-stroke-width": 1.2, "circle-opacity": 0.95 } });
    m.addLayer({ id: "metars-label", type: "symbol", source: "metars", minzoom: 6.5, layout: { "text-field": ["get", "icao"], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "text-offset": [0, 1.15], "text-anchor": "top" }, paint: { "text-color": light ? "#1C1C1E" : "#F2F2F7", "text-halo-color": light ? "rgba(255,255,255,.9)" : "rgba(0,0,0,.75)", "text-halo-width": 1.3 } });
    // Online centre sectors, drawn as their real airspace.
    m.addSource("firs", { type: "geojson", data: (data.current.firs ?? empty()) as ReturnType<typeof empty> });
    m.addLayer({ id: "fir-fill", type: "fill", source: "firs", filter: ["==", ["get", "part"], "area"], paint: { "fill-color": ["get", "col"], "fill-opacity": 0.05 } });
    m.addLayer({ id: "fir-line", type: "line", source: "firs", filter: ["==", ["get", "part"], "area"], paint: { "line-color": ["get", "col"], "line-width": 1, "line-opacity": 0.45 } });
    m.addLayer({ id: "fir-label", type: "symbol", source: "firs", filter: ["==", ["get", "part"], "label"], layout: { "text-field": ["get", "id"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-letter-spacing": 0.08, "text-allow-overlap": false }, paint: { "text-color": ["get", "col"], "text-halo-color": "rgba(6,12,26,.85)", "text-halo-width": 1.6 } });
    m.addSource("atc", { type: "geojson", data: data.current.atc as ReturnType<typeof empty> });
    m.addLayer({ id: "atc-halo", type: "circle", source: "atc", filter: ["==", ["get", "kind"], "app"], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["match", ["get", "kind"], "ctr", 14, "app", 8, 4], 9, ["match", ["get", "kind"], "ctr", 46, "app", 34, 18]], "circle-color": ["get", "col"], "circle-opacity": 0.12, "circle-stroke-color": ["get", "col"], "circle-stroke-width": 1.2, "circle-stroke-opacity": 0.55 } });
    m.addLayer({ id: "atc", type: "circle", source: "atc", filter: ["!=", ["get", "kind"], "twr"], paint: { "circle-radius": 4, "circle-color": ["get", "col"], "circle-stroke-color": "#fff", "circle-stroke-width": 1.4 } });
    m.addLayer({ id: "atc-label", type: "symbol", source: "atc", minzoom: 4, filter: ["!=", ["get", "kind"], "twr"], layout: { "text-field": ["concat", ["get", "callsign"], "\n", ["get", "freq"]], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true }, paint: { "text-color": ["get", "col"], "text-halo-color": light ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.8)", "text-halo-width": 1.4 } });
    m.addLayer({ id: "sel-before", type: "line", source: "sel-before", layout: { "line-cap": "round" }, paint: { "line-color": "#6C5CFF", "line-width": 3, "line-opacity": 0.55, "line-dasharray": [0.8, 1.6] } });
    m.addLayer({ id: "sel-ahead", type: "line", source: "sel-ahead", layout: { "line-cap": "round" }, paint: { "line-color": light ? "#3A6FD8" : "#9DB8FF", "line-width": 2.2, "line-opacity": 0.85, "line-dasharray": [2.4, 1.8] } });
    m.addLayer({ id: "sel-flown-glow", type: "line", source: "sel-flown", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.55)", "line-width": 7.5 } });
    m.addLayer({ id: "sel-flown", type: "line", source: "sel-flown", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#6C5CFF", "line-width": 4 } });
    m.addLayer({ id: "sel-at", type: "circle", source: "sel-at", paint: { "circle-radius": 17, "circle-color": "rgba(255,214,10,0.18)", "circle-stroke-color": "#FFD60A", "circle-stroke-width": 2 } });
    // Busy airports: a soft glow sized by how many real flights are filed in or out, and the count.
    m.addSource("busy", { type: "geojson", data: (data.current.busy ?? empty()) as ReturnType<typeof empty> });
    m.addLayer({ id: "busy-glow", type: "circle", source: "busy", maxzoom: 10, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, ["interpolate", ["linear"], ["get", "n"], 4, 8, 60, 22], 8, ["interpolate", ["linear"], ["get", "n"], 4, 22, 60, 60]], "circle-color": light ? "#0A84FF" : "#4FD8FF", "circle-opacity": light ? 0.2 : 0.26, "circle-blur": 0.75 } });
    m.addLayer({ id: "busy-ring", type: "circle", source: "busy", maxzoom: 10, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, ["interpolate", ["linear"], ["get", "n"], 4, 4, 60, 9], 8, ["interpolate", ["linear"], ["get", "n"], 4, 9, 60, 22]], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": light ? "#0A84FF" : "#7FE3FF", "circle-stroke-width": 1.4, "circle-stroke-opacity": 0.75 } });
    m.addLayer({ id: "busy-label", type: "symbol", source: "busy", minzoom: 4.2, maxzoom: 10, layout: { "text-field": ["concat", ["get", "icao"], " · ", ["to-string", ["get", "n"]]], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, -1.9], "text-anchor": "bottom", "symbol-sort-key": ["-", 0, ["get", "n"]] }, paint: { "text-color": light ? "#075AB3" : "#A8ECFF", "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(6,12,26,.9)", "text-halo-width": 1.6 } });
    m.addLayer({ id: "traffic-label", type: "symbol", source: "traffic", minzoom: 6.2, layout: { "text-field": ["step", ["zoom"], ["get", "cs"], 7.5, ["format", ["get", "cs"], {}, "\n", {}, ["get", "fl"], { "font-scale": 0.9, "text-font": ["literal", ["Noto Sans Regular"]] }]], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "text-offset": [0, 1.35], "text-anchor": "top", "text-optional": true }, paint: { "text-color": light ? "#1C1C1E" : "#EAF0FA", "text-halo-color": light ? "rgba(255,255,255,.95)" : "rgba(5,8,14,.85)", "text-halo-width": 1.4, "text-opacity": ["step", ["zoom"], ["case", ["get", "gnd"], 0, 1], 13.5, 1] } });
    // Aircraft on the ground pile up at big airports: hidden from afar, faint and small until you're close to the airport.
    m.addLayer({ id: "traffic", type: "symbol", source: "traffic", layout: { "icon-image": ["concat", "traffic-", ["get", "net"]], "icon-rotate": ["get", "hdg"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-size": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["get", "gnd"], 0.4, 0.55], 9, ["case", ["get", "gnd"], 0.6, 1], 14, 1] }, paint: { "icon-opacity": ["step", ["zoom"], ["case", ["get", "gnd"], 0, 0.95], 10.5, ["case", ["get", "gnd"], 0.55, 0.95], 13, 0.95] } });
    // Taxiway signs: black letters on a yellow board, like the real ones.
    if (!m.hasImage("gp-sign")) {
      const c = document.createElement("canvas"); c.width = 48; c.height = 48; const g = c.getContext("2d")!;
      const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
      g.fillStyle = "#111"; rr(2, 2, 44, 44, 8); g.fillStyle = "#FFD21F"; rr(5, 5, 38, 38, 6);
      m.addImage("gp-sign", { width: 48, height: 48, data: new Uint8Array(g.getImageData(0, 0, 48, 48).data.buffer) }, { pixelRatio: 2, stretchX: [[12, 36]], stretchY: [[12, 36]], content: [10, 8, 38, 40] });
    }
    // The sim's own airport: stands with numbers and lead-in lines, taxi paths with names, hold-short points.
    m.addSource("simlayout", { type: "geojson", data: simLayoutGeo(simLayoutRef.current) as never });
    const T = (t: string) => ["==", ["get", "t"], t] as never;
    m.addLayer({ id: "sl-stand", type: "fill", source: "simlayout", minzoom: 14.5, filter: T("stand"), paint: { "fill-color": light ? "rgba(10,108,255,.10)" : "rgba(100,181,255,.12)", "fill-outline-color": light ? "rgba(10,80,200,.45)" : "rgba(140,200,255,.45)" } });
    m.addLayer({ id: "sl-lane", type: "line", source: "simlayout", minzoom: 14.5, filter: T("lane"), paint: { "line-color": "#F5C518", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 14.5, 0.6, 18, 1.6], "line-dasharray": [3, 2] } });
    m.addLayer({ id: "sl-lead", type: "line", source: "simlayout", minzoom: 15.5, filter: T("lead"), layout: { "line-cap": "round" }, paint: { "line-color": "#F5C518", "line-width": ["interpolate", ["linear"], ["zoom"], 15.5, 0.8, 18, 2.2] } });
    m.addLayer({ id: "sl-taxi", type: "line", source: "simlayout", minzoom: 13, filter: T("taxi"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#F5C518", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 1.8, 18, 3.2] } });
    m.addLayer({ id: "sl-hold", type: "circle", source: "simlayout", minzoom: 14.5, filter: T("hold"), paint: { "circle-color": ["case", ["get", "ils"], "#FF9F0A", "#FF453A"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 14.5, 2.5, 18, 6], "circle-stroke-color": "#fff", "circle-stroke-width": 1.2 } });
    // Your taxi route: a green glow with a dashed line, like the taxi chart, under the taxiway signs.
    m.addSource("taxiroute", { type: "geojson", data: taxiGeo(taxiLineRef.current) as never });
    m.addLayer({ id: "taxiroute-glow", type: "line", source: "taxiroute", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#34C759", "line-opacity": 0.35, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 6, 17, 16] } });
    m.addLayer({ id: "taxiroute", type: "line", source: "taxiroute", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "#1E9E47" : "#4BE07A", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 2.2, 17, 5], "line-dasharray": [2, 1.4] } });
    m.addLayer({ id: "sl-taxi-name", type: "symbol", source: "simlayout", minzoom: 14.6, filter: ["all", T("taxi"), ["!=", ["get", "name"], ""]] as never, layout: { "symbol-placement": "line-center", "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12.5, "text-rotation-alignment": "viewport", "icon-image": "gp-sign", "icon-text-fit": "both", "icon-text-fit-padding": [3, 6, 3, 6], "icon-rotation-alignment": "viewport", "text-padding": 14 }, paint: { "text-color": "#111" } });
    m.addLayer({ id: "sl-stand-name", type: "symbol", source: "simlayout", minzoom: 15.8, filter: T("standname"), layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-padding": 2 }, paint: { "text-color": light ? "#0A3D91" : "#CFE4FF", "text-halo-color": light ? "#fff" : "#0B1220", "text-halo-width": 1.6 } });
    // Other aircraft on the ground (sim AI traffic and online pilots) in 3D, at their real spots and headings.
    m.addSource("traffic3d", { type: "geojson", data: empty() as never });
    m.addLayer({ id: "traffic3d", type: "fill-extrusion", source: "traffic3d", minzoom: 12, paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "top"], "fill-extrusion-vertical-gradient": true } });
    // Your aircraft in 3D: a low-poly airliner made of extrusions, with its shadow on the ground.
    m.addSource("ac3d", { type: "geojson", data: empty() as never });
    m.addSource("ac3d-shadow", { type: "geojson", data: empty() as never });
    m.addLayer({ id: "ac3d-shadow", type: "fill", source: "ac3d-shadow", paint: { "fill-color": "#000", "fill-opacity": light ? 0.22 : 0.4 } });
    m.addLayer({ id: "ac3d", type: "fill-extrusion", source: "ac3d", paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "top"], "fill-extrusion-opacity": 1, "fill-extrusion-vertical-gradient": true } });
    if (meshRef.current && !m.getLayer("ac3d-mesh")) { try { m.addLayer(meshRef.current.layer); } catch { /* WebGL refused it: the extruded model stays */ } }
  };

  useEffect(() => {
    if (!el.current) return;
    // Build the map just after the screen has appeared, not in the same moment as the tap: creating
    // a WebGL map is the heaviest part of opening a screen, and doing it first made switching stutter.
    let m: maplibregl.Map | null = null, cancelled = false, r1 = 0, t1 = 0;
    const create = (): maplibregl.Map => {
      kindRef.current = wanted;
      const m = new maplibregl.Map({
        container: el.current!, style: styleFor(wanted), center: aircraft ? [aircraft.lon, aircraft.lat] : center ?? [0, 30], zoom: aircraft ? 7 : startZoom ?? (center ? 14 : 1.6),
        attributionControl: { compact: true }, interactive, dragRotate: false, pitchWithRotate: false, fadeDuration: 150,
        // 3x phone screens: draw at 2x. About half the pixels every frame, and no visible difference at map scale.
        // iPad: a little under full resolution, a big saving for the graphics chip with no visible loss.
        pixelRatio: Math.min(window.devicePixelRatio || 1, COARSE ? 1.5 : 2),
      });
      map.current = m; if (location.search.includes("gpdebug")) (window as unknown as { __gpMap?: unknown }).__gpMap = m;
      let failures = 0;
      m.on("error", (e) => {
        const msg = String((e as { error?: { message?: string; status?: number } }).error?.message ?? "");
        // A whole style that can't load means we're offline: fall back to coastlines.
        // Only the style or the tile index failing counts; a few missing tiles are normal.
        const k = kindRef.current;
        if (k === "offline") return;
        if (k === "satellite") {
          // Labels missing is fine; imagery failing over and over means no connection.
          if (/tiles\.maps\.eox\.at/i.test(msg) && ++failures >= 8) setTilesOk(false);
        } else if (/openfreemap\.org\/(styles\/[a-z]+|planet)(?=[\s"')]|$)/i.test(msg)) {
          setTilesOk(false);
        }
      });
      m.on("style.load", () => {
        // Low sun from the south-west: building walls shade clearly, so you can tell how tall and big they are.
        try { m.setLight({ anchor: "map", position: [1.4, 210, 38], color: "#ffffff", intensity: 0.62 }); } catch { /* older engine */ }
        addOverlays(m); setReady(true);
      });
      m.on("click", "traffic", (e) => {
        const f = e.features?.[0];
        if (f) handlers.current.onSelectTraffic?.(JSON.parse(String(f.properties?.raw ?? "null")));
      });
      m.on("click", (e) => {
        if (m.getLayer("traffic") && !m.queryRenderedFeatures(e.point, { layers: ["traffic"] }).length) handlers.current.onSelectTraffic?.(null);
      });
      const fixClick = (e: maplibregl.MapLayerMouseEvent) => { const f = e.features?.[0]; if (f) { e.originalEvent.stopPropagation(); handlers.current.onSelectFix?.(Number(f.properties?.i)); } };
      m.on("click", "fixes", fixClick); m.on("click", "fixes-vnav", fixClick);
      for (const id of ["fixes", "fixes-vnav"]) { m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; }); m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; }); }
      m.on("click", "atc", (e) => { const f = e.features?.[0]; if (f) handlers.current.onSelectAtc?.(JSON.parse(String(f.properties?.raw ?? "null"))); });
      m.on("click", "metars", (e) => { const f = e.features?.[0]; if (f) handlers.current.onSelectMetar?.(JSON.parse(String(f.properties?.raw ?? "null"))); });
      for (const id of ["atc", "metars"]) { m.on("mouseenter", id, () => (m.getCanvas().style.cursor = "pointer")); m.on("mouseleave", id, () => (m.getCanvas().style.cursor = "")); }
      const view = () => { const b = m.getBounds(); handlers.current.onView?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], m.getZoom()); };
      m.on("moveend", view); m.once("idle", view);
      m.on("mouseenter", "traffic", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "traffic", () => (m.getCanvas().style.cursor = ""));
      // A pinch or scroll by the user wins over the automatic ground zoom.
      m.on("zoomstart", (e) => { if ((e as { originalEvent?: unknown }).originalEvent) zoomGoal.current = null; });
      m.on("dragstart", () => { cancelAnimationFrame(glideRaf.current); handlers.current.onUserMove?.(); });
      return m;
    };
    r1 = requestAnimationFrame(() => { r1 = requestAnimationFrame(() => { t1 = window.setTimeout(() => { if (!cancelled && el.current) m = create(); }, 90); }); });
    return () => { cancelled = true; cancelAnimationFrame(r1); window.clearTimeout(t1); cancelAnimationFrame(glideRaf.current); cancelAnimationFrame(acRaf.current); acRaf.current = 0; acMarker.current?.remove(); acMarker.current = null; window.clearTimeout(trailTimer.current); trailTimer.current = 0; map.current = null; const old = m; if (old) window.setTimeout(() => freeMap(old), 700); }; // freed after the next screen is up
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 3D: terrain under the map and a tilted camera; 2D: flat and north-up.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (threeD && !lite && m.getSource("gp-dem")) {
      try { m.setTerrain({ source: "gp-dem", exaggeration: 1.25 }); } catch { /* terrain unsupported */ }
      try {
        m.setSky({ "sky-color": "#1d4fbf", "horizon-color": "#9cc8ff", "fog-color": "#cfe2ff", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.25, "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 12, 0.6] } as never);
      } catch { /* sky unsupported */ }
      const c = m.getCenter();
      glide(m, { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: 60, bearing: m.getBearing(), top: 0 }, 900);
    } else {
      cancelAnimationFrame(glideRaf.current);
      try { m.setTerrain(null); } catch { /* ignore */ }
      m.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700 });
    }
  }, [threeD, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const redraw = () => { const a = acAnim.current?.at(performance.now()); if (a) draw3d(a[0], a[1], a[2], true); else if (!threeDRef.current) draw3d(0, 0, 0, true); drawTraffic3d(); };
    redraw();
    m.on("zoomend", redraw);
    m.on("moveend", drawTraffic3d);
    // Zoomed right in (about 50 m across the scale bar or less): tilt the camera so the buildings stand up in 3D.
    // Zoom back out and it lies flat again. A tilt you set yourself is left alone.
    const autoTilt = () => {
      if (threeDRef.current || !interactiveRef.current) return;
      const z = m.getZoom(), pitch = m.getPitch();
      if (z >= 16.6 && pitch < 5) { autoTilted.current = true; m.easeTo({ pitch: 58, duration: 700 }); }
      else if (z < 15.6 && autoTilted.current && pitch > 5) { autoTilted.current = false; m.easeTo({ pitch: 0, duration: 600 }); }
    };
    m.on("zoomend", autoTilt);
    return () => { m.off("zoomend", redraw); m.off("moveend", drawTraffic3d); m.off("zoomend", autoTilt); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threeD, ready]);

  // Stands and gates near the aircraft
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc = { type: "FeatureCollection" as const, features: stands.map((s) => ({ type: "Feature" as const, properties: { ref: s.ref, kind: s.kind }, geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] } })) };
    data.current.stands = fc;
    (m.getSource("stands") as GeoJSONSource | undefined)?.setData(fc);
  }, [ready, stands]);

  // Switch base map when the setting, theme or connectivity changes.
  useEffect(() => {
    const m = map.current;
    if (!m || kindRef.current === wanted) return;
    kindRef.current = wanted;
    setReady(false);
    m.setStyle(styleFor(wanted));
  }, [wanted]);

  // The aircraft you tapped: its track, and the way to where it's going
  const selFitted = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("sel-before") as GeoJSONSource | undefined)?.setData(line(smoothTrack(selTrack?.before ?? [])));
    (m.getSource("sel-flown") as GeoJSONSource | undefined)?.setData(line(smoothTrack(selTrack ? [...selTrack.flown, selTrack.at] : [])));
    (m.getSource("sel-ahead") as GeoJSONSource | undefined)?.setData(line(selTrack?.ahead ?? []));
    (m.getSource("sel-at") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: selTrack ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: selTrack.at } }] : [] });
    if (selTrack && selFitted.current !== selTrack.key) {
      selFitted.current = selTrack.key;
      const pts = [...selTrack.before, ...selTrack.flown, ...selTrack.ahead, selTrack.at] as Array<[number, number]>;
      if (pts.length > 1) {
        const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
        m.fitBounds(b, { padding: { top: 80, bottom: 260, left: 60, right: 60 }, duration: 900, maxZoom: 9 });
        handlers.current.onUserMove?.();
      }
    }
    if (!selTrack) selFitted.current = null;
  }, [ready, selTrack]);

  // Past flights
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !history) return;
    data.current.history = history;
    (m.getSource("history") as GeoJSONSource | undefined)?.setData(multi(history));
    const pts = history.flat();
    if (pts.length > 1 && !fitted.current) {
      fitted.current = true;
      const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      m.fitBounds(b, { padding: 50, duration: 0, maxZoom: 6 });
    }
  }, [ready, history]);

  // Show the whole route when asked.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !fitRoute) return;
    // A follow glide still running would pull the camera straight back (it moves the map every frame).
    cancelAnimationFrame(glideRaf.current); zoomGoal.current = null;
    const pts = [...(data.current.route as Array<[number, number]>)];
    if (aircraft) pts.push([aircraft.lon, aircraft.lat]);
    if (pts.length < 2) return;
    const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    const narrow = m.getContainer().clientWidth < 700;
    m.fitBounds(b, { padding: narrow ? { top: 90, bottom: 230, left: 30, right: 30 } : { top: 90, bottom: 120, left: 70, right: 420 }, duration: 900, maxZoom: 10, pitch: 0, bearing: 0 });
  }, [fitRoute, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !fitBox) return;
    cancelAnimationFrame(glideRaf.current); zoomGoal.current = null;
    const el = m.getContainer(), wide = el.clientWidth > 900;
    const pad = wide ? { top: 90, bottom: 90, left: 60, right: Math.min(540, el.clientWidth * 0.5) } : { top: 70, bottom: Math.round(el.clientHeight * 0.6), left: 30, right: 70 };
    const [w, s2, e, n] = fitBox.box;
    try { m.fitBounds([[w, s2], [e, n]], { padding: pad, maxZoom: 11.5, duration: 700 }); } catch { /* too small to fit */ }
  }, [fitBox, ready]);

  // Runway lines from the flight setup.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    // Greyed-out options under the others, the one you're pointing at on top (like Navigraph).
    const order = { dim: -1, preview: 0, set: 1, hot: 2 } as const;
    const feats: unknown[] = [];
    for (const l of [...runwayLines].sort((a, b) => order[a.state] - order[b.state])) {
      feats.push({ type: "Feature", properties: { kind: l.kind, state: l.state, label: l.label, lineLabel: l.box ? "" : l.label }, geometry: { type: "LineString", coordinates: l.coords } });
      const at = l.boxEnd ? l.coords[l.coords.length - 1] : l.coords[0];
      if (l.box && at) feats.push({ type: "Feature", properties: { pt: "box", kind: l.kind, state: l.state, label: l.label }, geometry: { type: "Point", coordinates: at } });
      for (const f of l.fixes ?? []) feats.push({ type: "Feature", properties: { pt: "fix", kind: l.kind, ident: f.ident, alt: f.alt ? `\n${f.alt}` : "" }, geometry: { type: "Point", coordinates: [f.lon, f.lat] } });
    }
    (m.getSource("rwlines") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: feats } as never);
  }, [ready, runwayLines]);

  // Route (plan): only when the plan changes.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const route = plan ? [[plan.origin.lon, plan.origin.lat], ...plan.fixes.map((f) => [f.lon, f.lat]), [plan.destination.lon, plan.destination.lat]] : [];
    data.current.route = route;
    (m.getSource("route") as GeoJSONSource | undefined)?.setData(line(route));
    const fx = { type: "FeatureCollection" as const, features: (plan?.fixes ?? []).map((f, i) => {
      const vnav = /^T\/?[CD]$|^TO[CD]$/.test(f.ident);
      const alt = f.altitudeFt == null ? "" : f.altitudeFt >= 10000 ? `FL${String(Math.round(f.altitudeFt / 100)).padStart(3, "0")}` : `${Math.round(f.altitudeFt / 100) * 100} ft`;
      return { type: "Feature" as const, properties: { i, vnav, ident: vnav ? (/C$/.test(f.ident) ? "T/C" : "T/D") : f.ident, altLabel: alt ? `\n${alt}` : "" }, geometry: { type: "Point" as const, coordinates: [f.lon, f.lat] } };
    }) };
    data.current.fixes = fx;
    (m.getSource("fixes") as GeoJSONSource | undefined)?.setData(fx);
    // SID from the origin through its fixes; STAR through its fixes to the destination.
    const feats: Array<{ type: "Feature"; properties: { kind: string; name: string }; geometry: { type: "LineString"; coordinates: number[][] } }> = [];
    if (plan?.sid && showSid) { const c = [[plan.origin.lon, plan.origin.lat], ...plan.fixes.filter((f) => f.proc === "sid").map((f) => [f.lon, f.lat])]; if (c.length > 1) feats.push({ type: "Feature", properties: { kind: "sid", name: plan.sid }, geometry: { type: "LineString", coordinates: c } }); }
    if (plan?.star && showStar) { const c = [...plan.fixes.filter((f) => f.proc === "star").map((f) => [f.lon, f.lat]), [plan.destination.lon, plan.destination.lat]]; if (c.length > 1) feats.push({ type: "Feature", properties: { kind: "star", name: plan.star }, geometry: { type: "LineString", coordinates: c } }); }
    data.current.procs = { type: "FeatureCollection", features: feats };
    (m.getSource("procs") as GeoJSONSource | undefined)?.setData(data.current.procs as never);
    if (!fitted.current && route.length > 1 && !aircraft) {
      fitted.current = true;
      const b = (route as Array<[number, number]>).reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(route[0] as [number, number], route[0] as [number, number]));
      m.fitBounds(b, { padding: 60, duration: 0, maxZoom: 9 });
    }
  }, [ready, plan, showSid, showStar]);

  // Zoom buttons on the map screen.
  useEffect(() => {
    const z = (e: Event) => { const m = map.current; if (m) m.easeTo({ zoom: m.getZoom() + Number((e as CustomEvent).detail ?? 0), duration: 300 }); };
    window.addEventListener("glidepath-zoom", z); return () => window.removeEventListener("glidepath-zoom", z);
  }, []);

  // Holding patterns.
  const holdsKey = JSON.stringify(holds);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const feats = holds.flatMap((h) => {
      const shape = holdShape(h);
      const mid = shape[Math.floor(shape.length * 0.75)]!;
      return [
        { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: shape } },
        { type: "Feature" as const, properties: { label: `HOLD ${h.ident}\n${String(Math.round(h.inboundDeg)).padStart(3, "0")}° ${h.right ? "R" : "L"} · ${h.legMin} min` }, geometry: { type: "Point" as const, coordinates: mid } },
      ];
    });
    (m.getSource("holds") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: feats } as never);
  }, [ready, holdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Active leg: from the aircraft to the waypoint it's flying to.
  const legKey = aircraft && plan && nextFix != null ? `${nextFix}:${aircraft.lat.toFixed(3)}:${aircraft.lon.toFixed(3)}` : "";
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const to = plan && nextFix != null ? (nextFix < plan.fixes.length ? plan.fixes[nextFix] : plan.destination) : null;
    (m.getSource("active-leg") as GeoJSONSource | undefined)?.setData(line(aircraft && to ? [[aircraft.lon, aircraft.lat], [to.lon, to.lat]] : []));
  }, [ready, legKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trail: smoothed, coloured by altitude, joined to the aircraft. At most about once a second (the map re-tiles the line each time).
  const trailTimer = useRef(0);
  const trailAt = useRef(0);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const draw = () => {
      trailAt.current = performance.now(); trailTimer.current = 0;
      if (map.current !== m) return; // this map was closed (screen change) before the update ran
      const t = trailDisplay(trail, aircraft ? { lon: aircraft.lon, lat: aircraft.lat, alt: aircraft.alt ?? null } : null);
      data.current.trail = t.coords;
      data.current.trailGradient = t.gradient;
      (m.getSource("trail") as GeoJSONSource | undefined)?.setData(line(t.coords));
      for (const id of ["trail", "trail-glow"]) if (m.getLayer(id)) m.setPaintProperty(id, "line-gradient", t.gradient as never);
      setTrailShown(t.coords.length > 1);
      if (!fitted.current && t.coords.length > 1 && !aircraft && !plan) {
        fitted.current = true;
        const pts = t.coords as Array<[number, number]>;
        const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
        m.fitBounds(b, { padding: 60, duration: 0, maxZoom: 9 });
      }
    };
    const since = performance.now() - trailAt.current;
    if (since > 900) draw();
    else if (!trailTimer.current) trailTimer.current = window.setTimeout(draw, 900 - since);
  }, [ready, trail, aircraft?.lat, aircraft?.lon]);
  useEffect(() => () => window.clearTimeout(trailTimer.current), []);

  // The sim's airport layout
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("simlayout") as GeoJSONSource | undefined)?.setData(simLayoutGeo(simLayout) as never);
  }, [ready, simLayout]);
  useEffect(() => {
    if (!ready || !map.current) return;
    (map.current.getSource("taxiroute") as GeoJSONSource | undefined)?.setData(taxiGeo(taxiLine) as never);
  }, [ready, taxiLine]);

  // Traffic
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc = {
      type: "FeatureCollection" as const,
      features: traffic.map((p) => ({ type: "Feature" as const, properties: { hdg: p.hdg, net: p.network, cs: p.callsign, fl: p.altFt >= 18000 ? `FL${String(Math.round(p.altFt / 100)).padStart(3, "0")}` : `${(Math.round(p.altFt / 100) * 100).toLocaleString()} ft`, gnd: p.gsKt < 45 && p.altFt < 15000, raw: JSON.stringify(p) }, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] } })),
    };
    data.current.traffic = fc;
    (m.getSource("traffic") as GeoJSONSource | undefined)?.setData(fc);
    drawTraffic3d();
  }, [ready, traffic, threeD]);

  // Busy airports
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc = { type: "FeatureCollection" as const, features: busy.map((b) => ({ type: "Feature" as const, properties: { icao: b.icao, n: b.n }, geometry: { type: "Point" as const, coordinates: [b.lon, b.lat] } })) };
    data.current.busy = fc;
    (m.getSource("busy") as GeoJSONSource | undefined)?.setData(fc);
  }, [ready, busy]);

  // Ground traffic in 3D (3D view only, close in): real positions and headings, real size so they fit the stands.
  const drawTraffic3d = () => {
    const m = map.current;
    const src = m?.getSource("traffic3d") as GeoJSONSource | undefined;
    if (!m || !src) return;
    if (!threeDRef.current || m.getZoom() < 12) { src.setData(empty() as never); return; }
    const k = Math.max(1, planeScale(m.getZoom()) * 0.45);
    const c = m.getCenter();
    const near = trafficRef.current.filter((p) => p.gsKt < 45 && Math.abs(p.lat - c.lat) < 0.15 && Math.abs(p.lon - c.lng) < 0.25).slice(0, 80);
    const features = near.flatMap((p) => planeExtrusion(p.lon, p.lat, p.hdg, k, 0).body.features);
    src.setData({ type: "FeatureCollection", features } as never);
  };

  // ATC
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc = { type: "FeatureCollection" as const, features: atc.map((c) => ({ type: "Feature" as const, properties: {
      callsign: c.callsign.replace(/_/g, " "), freq: c.frequency ?? "", col: NET_COLOR[c.network], raw: JSON.stringify(c),
      kind: /CTR|FSS|Centre|Flight service/i.test(`${c.callsign} ${c.facility}`) ? "ctr" : /APP|DEP|Approach/i.test(`${c.callsign} ${c.facility}`) ? "app" : "twr",
    }, geometry: { type: "Point" as const, coordinates: [c.lon, c.lat] } })) };
    data.current.atc = fc;
    (m.getSource("atc") as GeoJSONSource | undefined)?.setData(fc);

    // Centre sectors (loaded on demand, once).
    let stop = false;
    onlineFirs(centres.length ? centres : atc, (c) => NET_COLOR[c.network] ?? "#30D158").then((firs) => { if (stop) return; data.current.firs = firs; (m.getSource("firs") as GeoJSONSource | undefined)?.setData(firs as never); }).catch(() => undefined);

    // Airport badges: D G T A (and i for ATIS) for the positions online.
    atcMarkers.current.forEach((mk) => mk.remove());
    const byApt = new Map<string, { lat: number; lon: number; items: PlacedController[] }>();
    for (const c of atc) {
      if (/_(CTR|FSS)$/i.test(c.callsign)) continue;
      if (!/_(DEL|GND|TWR|APP|DEP|ATIS|RMP)$/i.test(c.callsign) && !/Delivery|Ground|Tower|Approach/i.test(c.facility)) continue;
      let code = c.callsign.toUpperCase().split("_")[0]!;
      if (code.length === 3) code = `K${code}`;
      const e = byApt.get(code) ?? { lat: c.lat, lon: c.lon, items: [] };
      e.items.push(c);
      byApt.set(code, e);
    }
    atcMarkers.current = [...byApt.entries()].map(([code, e]) => {
      const has = (re: RegExp) => e.items.some((c) => re.test(c.callsign) || re.test(c.facility));
      const el = document.createElement("button");
      el.className = "atc-badge";
      el.type = "button";
      el.setAttribute("aria-label", `${code} ATC: ${e.items.map((c) => c.callsign).join(", ")}`);
      const letters = [["D", /_DEL$|Delivery/i, "d"], ["G", /_GND$|_RMP$|Ground/i, "g"], ["T", /_TWR$|Tower/i, "t"], ["A", /_(APP|DEP)$|Approach/i, "a"], ["i", /_ATIS$/i, "i"]] as const;
      el.innerHTML = `<b>${code}</b><span>${letters.filter(([, re]) => has(re)).map(([l, , k]) => `<i class="${k}">${l}</i>`).join("")}</span>`;
      el.onclick = (ev) => { ev.stopPropagation(); const best = e.items.find((c) => /_TWR$/i.test(c.callsign)) ?? e.items[0]!; handlers.current.onSelectAtc?.(best); };
      el.dataset.rank = String(e.items.length);
      return new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([e.lon, e.lat]).addTo(m);
    });
    // Zoomed out, badges overlap: show the busiest airports and hide the ones underneath.
    const declutter = () => {
      const shown: DOMRect[] = [];
      const list = atcMarkers.current.map((mk) => mk.getElement()).sort((a, b) => Number(b.dataset.rank) - Number(a.dataset.rank));
      for (const el of list) el.style.visibility = "";
      for (const el of list) {
        const r = el.getBoundingClientRect();
        const hit = shown.some((o) => r.left < o.right + 2 && r.right > o.left - 2 && r.top < o.bottom + 2 && r.bottom > o.top - 2);
        if (hit) el.style.visibility = "hidden"; else shown.push(r);
      }
    };
    declutter();
    m.on("moveend", declutter);
    return () => { stop = true; m.off("moveend", declutter); };
  }, [ready, atc, centres.length]);

  // METAR dots
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc = { type: "FeatureCollection" as const, features: metars.map((w) => ({ type: "Feature" as const, properties: { icao: w.icao, cat: w.category, raw: JSON.stringify(w) }, geometry: { type: "Point" as const, coordinates: [w.lon, w.lat] } })) };
    data.current.metars = fc;
    (m.getSource("metars") as GeoJSONSource | undefined)?.setData(fc);
  }, [ready, metars]);

  // Rain radar
  useEffect(() => {
    const m = map.current;
    data.current.radar = radarTiles;
    if (!m || !ready) return;
    if (m.getLayer("radar")) m.removeLayer("radar");
    if (m.getSource("radar")) m.removeSource("radar");
    if (radarTiles) addRadar(m, radarTiles);
  }, [ready, radarTiles]);

  // Animated radar: one layer per frame, only the current one visible.
  const framesKey = radarFrames?.map((f) => f.time).join(",") ?? "";
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const style = m.getStyle();
    for (const l of style.layers ?? []) if (l.id.startsWith("radarf-")) m.removeLayer(l.id);
    for (const id of Object.keys(style.sources ?? {})) if (id.startsWith("radarf-")) m.removeSource(id);
    if (!radarFrames?.length) return;
    const before = m.getLayer("route-casing") ? "route-casing" : undefined;
    radarFrames.forEach((f, i) => {
      m.addSource(`radarf-${i}`, { type: "raster", tiles: [f.tiles], tileSize: 256, maxzoom: 7, attribution: i === 0 ? '<a href="https://www.rainviewer.com" target="_blank">RainViewer</a>' : undefined });
      m.addLayer({ id: `radarf-${i}`, type: "raster", source: `radarf-${i}`, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 250 }, "raster-fade-duration": 0 } }, before);
    });
  }, [ready, framesKey]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !radarFrames?.length) return;
    radarFrames.forEach((_, i) => { if (m.getLayer(`radarf-${i}`)) m.setPaintProperty(`radarf-${i}`, "raster-opacity", i === radarIndex ? radarOpacity : 0); });
  }, [ready, framesKey, radarIndex, radarOpacity]);

  // Airports (HTML markers)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    aptMarkers.current.forEach((mk) => mk.remove());
    aptMarkers.current = airports.map((a) => {
      const d = document.createElement("div");
      d.className = "apt-marker";
      d.innerHTML = `<span class="apt-dot ${a.role}"></span><span class="apt-label">${a.code}</span>`;
      return new maplibregl.Marker({ element: d, anchor: "left" }).setLngLat([a.lon, a.lat]).addTo(m);
    });
  }, [airports.map((a) => a.code + a.role).join()]);

  // 3D aircraft: redrawn at most ~20 times a second, only in the 3D view.
  const last3d = useRef(0);
  const liftRef = useRef(0);
  liftRef.current = onGround ? 0 : 1;
  // The real 3D airliner (three.js), loaded the first time 3D is switched on. Until it's ready,
  // or if WebGL can't run it, the extruded model below stands in.
  const meshRef = useRef<Awaited<ReturnType<typeof import("./plane3dMesh")["createPlaneLayer"]>> | null>(null);
  const attRef = useRef({ pitch: 0, bank: 0 });
  attRef.current = { pitch: aircraft?.pitch ?? 0, bank: aircraft?.bank ?? 0 };
  const draw3d = (lo: number, la: number, h: number, force = false) => {
    const m = map.current;
    if (!m || !m.getSource("ac3d")) return;
    const on = threeDRef.current;
    if (acMarker.current) acMarker.current.getElement().classList.toggle("ac-hidden", on);
    // 2D: clear the 3D model once, not 20 times a second (each update makes the whole map redraw).
    if (!on) { if (shown3d.current || force) { (m.getSource("ac3d") as GeoJSONSource).setData(empty() as never); (m.getSource("ac3d-shadow") as GeoJSONSource).setData(empty() as never); meshRef.current?.set(null); shown3d.current = false; } return; }
    const now = performance.now();
    if (!force && now - last3d.current < 50) return;
    last3d.current = now; shown3d.current = true;
    const k = planeScale(m.getZoom());
    const p = on ? planeExtrusion(lo, la, h, k, liftRef.current * 9 * k) : null;
    const mesh = meshRef.current && !meshRef.current.broken && m.getLayer("ac3d-mesh") ? meshRef.current : null;
    // With the real model up, the extrusion only provides the shadow.
    (m.getSource("ac3d") as GeoJSONSource).setData((mesh ? empty() : p?.body ?? empty()) as never);
    (m.getSource("ac3d-shadow") as GeoJSONSource).setData((p?.shadow ?? empty()) as never);
    mesh?.set({ lon: lo, lat: la, hdg: h, pitch: Math.max(-15, Math.min(20, attRef.current.pitch)), bank: Math.max(-35, Math.min(35, attRef.current.bank)), k, lift: liftRef.current * 9 * k });
  };

  // Load the real 3D airliner the first time 3D is switched on.
  useEffect(() => {
    if (!threeD || meshRef.current) return;
    let live = true;
    void import("./plane3dMesh").then((mod) => {
      if (!live || meshRef.current) return;
      meshRef.current = mod.createPlaneLayer();
      // If the model ever fails, go back to the extruded one on the next frame.
      meshRef.current.onBroken(() => { const mm = map.current; try { if (mm?.getLayer("ac3d-mesh")) mm.removeLayer("ac3d-mesh"); } catch { /* ignore */ } const a = acAnim.current?.at(performance.now()); if (a) draw3d(a[0], a[1], a[2], true); });
      const m = map.current;
      if (m && m.getLayer("ac3d") && !m.getLayer("ac3d-mesh")) { try { m.addLayer(meshRef.current.layer); } catch { /* keep the extruded model */ } }
      const a = acAnim.current?.at(performance.now()); if (a) draw3d(a[0], a[1], a[2], true);
    }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threeD]);

  // In 3D the model stands in for the flat icon, even when nothing is moving (a paused replay).
  useEffect(() => { if (acMarker.current) acMarker.current.getElement().classList.toggle("ac-hidden", threeD); }, [threeD, !!aircraft]);

  // Stop following: let the camera rest where it is (a running glide would keep moving it).
  useEffect(() => { if (!follow) { cancelAnimationFrame(glideRaf.current); zoomGoal.current = null; } }, [follow]);

  // Own aircraft
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!aircraft) {
      acMarker.current?.remove();
      acMarker.current = null;
      acAnim.current = null;
      return;
    }
    if (!acMarker.current) {
      const d = document.createElement("div");
      d.className = "own-ac";
      d.innerHTML = `<span class="own-ac-pulse"></span><svg viewBox="0 0 48 48" width="46" height="46"><defs><linearGradient id="gp-fus" x1="0" x2="1"><stop offset="0" stop-color="#D9E3EF"/><stop offset=".5" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9D5E3"/></linearGradient></defs><path d="${AIRLINER_PATH}" fill="url(#gp-fus)" stroke="#0A6CFF" stroke-width="1.4" stroke-linejoin="round"/><path d="${ENGINES}" fill="#7C8DA6"/><path d="M22.4 5.6h3.2" stroke="#2B3A55" stroke-width="1.6" stroke-linecap="round"/></svg>`;
      acMarker.current = new maplibregl.Marker({ element: d, rotationAlignment: "map" }).setLngLat([aircraft.lon, aircraft.lat]).addTo(m);
    }
    // Glide the aircraft between updates at 60 fps instead of jumping (updates arrive a few times a second).
    {
      const now = performance.now();
      const a = acAnim.current;
      const cur = a ? a.at(now) : [aircraft.lon, aircraft.lat, aircraft.hdg] as [number, number, number];
      const dur = a ? Math.min(1500, Math.max(120, now - a.t0)) : 0;
      const far = Math.abs(cur[0] - aircraft.lon) + Math.abs(cur[1] - aircraft.lat) > 0.5; // teleport (slew, new flight): no glide
      const from = far ? [aircraft.lon, aircraft.lat, aircraft.hdg] as [number, number, number] : cur;
      const to: [number, number, number] = [aircraft.lon, aircraft.lat, aircraft.hdg];
      const dh = ((to[2] - from[2] + 540) % 360) - 180;
      acAnim.current = {
        t0: now,
        end: now + dur,
        at: (t) => { const k = dur ? Math.min(1, (t - now) / dur) : 1; return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + dh * k]; },
      };
      if (!acRaf.current) {
        const step = () => {
          const an = acAnim.current, mk = acMarker.current;
          if (!an || !mk || !map.current) { acRaf.current = 0; return; }
          const [lo, la, h] = an.at(performance.now());
          // Move the marker only when it would visibly move (a third of a pixel, or a quarter of a degree).
          const pr = acLast.current, mm = map.current;
          let moved = true;
          if (pr) { try { const a = mm.project([pr[0], pr[1]]), b = mm.project([lo, la]); moved = Math.hypot(b.x - a.x, b.y - a.y) >= 0.33 || Math.abs(((h - pr[2] + 540) % 360) - 180) >= 0.25; } catch { /* draw */ } }
          const due = performance.now() - acDraw.current >= MIN_FRAME || performance.now() >= an.end;
          if (due && (moved || performance.now() >= an.end)) { mk.setLngLat([lo, la]).setRotation(h); acLast.current = [lo, la, h]; }
          if (due) { acDraw.current = performance.now(); draw3d(lo, la, h); }
          // Stop when the glide is done, so nothing runs between updates (saves battery on iPad).
          acRaf.current = performance.now() < an.end + 32 ? requestAnimationFrame(step) : 0;
        };
        acRaf.current = requestAnimationFrame(step);
      }
    }
    if (follow && threeDRef.current) {
      // Chase camera: behind the aircraft, closer on the ground, wider in the cruise.
      const h = agl ?? 0;
      const zoom = onGround ? 16.2 : h < 1500 ? 14 : h < 5000 ? 12.2 : h < 15000 ? 10.4 : 8.6;
      glide(m, { center: [aircraft.lon, aircraft.lat], bearing: (aircraft.hdg + chaseOffset + 360) % 360, pitch: onGround ? 58 : 64, zoom, top: 140 }, chaseOffset ? 600 : 950);
    } else if (follow) {
      // On the ground, zoom in once so taxiways and gates are readable.
      if (onGround && !groundZoomed.current && m.getZoom() < 15) zoomGoal.current = 15.2;
      // After take-off, step back out so the camera can keep up.
      if (!onGround && groundZoomed.current && m.getZoom() > 11.5) zoomGoal.current = 10.5;
      groundZoomed.current = onGround;
      if (zoomGoal.current !== null && Math.abs(m.getZoom() - zoomGoal.current) < 0.05) zoomGoal.current = null;
      const z = zoomGoal.current ?? Math.max(m.getZoom(), 5);
      // Ease-out glide: starts fast, so frequent position updates never leave the camera behind.
      glide(m, { center: [aircraft.lon, aircraft.lat], zoom: z, pitch: autoTilted.current ? m.getPitch() : 0, bearing: m.getBearing(), top: 0 }, 450);
    }
  }, [aircraft?.lat, aircraft?.lon, aircraft?.hdg, follow, threeD, chaseOffset]);

  return (
    <>
      <div ref={el} className="map" />
      <div className="map-vignette" aria-hidden="true" />
      {trailShown && (
        <div className="trail-key" aria-label="Trail colour shows altitude">
          <span className="tk-bar" aria-hidden="true" />
          <span className="tk-l"><b>0</b><b>10k</b><b>20k</b><b>30k</b><b>40k ft</b></span>
        </div>
      )}
      {!tilesOk && <div className="map-note"><div className="notice info">The map couldn't load, so you're seeing coastlines only. Your flight, trail and traffic are still live. <button className="linklike" onClick={() => setTilesOk(true)}>Try again</button></div></div>}
    </>
  );
}

/**
 * Airport detail on every base map: aprons, taxiways (yellow, with their names),
 * runways (with numbers and centre lines), gates, and airport names.
 * From OpenStreetMap via OpenFreeMap. Plus a soft terrain shade.
 */
function addRadar(m: MLMap, tiles: string) {
  if (m.getSource("radar")) return;
  m.addSource("radar", { type: "raster", tiles: [tiles], tileSize: 256, maxzoom: 7, attribution: '<a href="https://www.rainviewer.com" target="_blank">RainViewer</a>' });
  const before = m.getLayer("route-casing") ? "route-casing" : undefined;
  m.addLayer({ id: "radar", type: "raster", source: "radar", paint: { "raster-opacity": 0.62, "raster-fade-duration": 200 } }, before);
}

function addAirportLayers(m: MLMap, kind: Kind) {
  if (kind === "offline") return;
  const light = LIGHT_KINDS.includes(kind);
  const std = kind === "std-light" || kind === "std-dark";
  const sat = kind === "satellite";
  const runwayColor = sat ? "rgba(20,24,32,0)" : light ? "#5E626C" : "#6A6F7A";
  // The Standard map already has these tiles; reuse them (one download, one credit line).
  const omt = m.getSource("omt") ? "omt" : "gp-omt";
  if (omt === "gp-omt" && !m.getSource("gp-omt")) m.addSource("gp-omt", { type: "vector", url: `${OFM}/planet` });
  if (!m.getSource("gp-dem")) m.addSource("gp-dem", { type: "raster-dem", tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium", attribution: DEM_ATTR });
  const before = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
  const add = (l: Parameters<MLMap["addLayer"]>[0], under = true) => { if (!m.getLayer(l.id)) m.addLayer(l, under ? before : undefined); };
  if (!m.getSource("gp-dem-hs")) m.addSource("gp-dem-hs", { type: "raster-dem", tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium" });
  add({ id: "gp-hillshade", type: "hillshade", source: "gp-dem-hs", maxzoom: 14, paint: { "hillshade-exaggeration": kind === "chart" ? 0 : kind === "satellite" ? 0.12 : std ? (light ? 0.14 : 0.22) : light ? 0.3 : 0.45, "hillshade-shadow-color": light ? "#5a6b85" : "#000814", "hillshade-highlight-color": light ? "#ffffff" : "#4a6aa8", "hillshade-accent-color": light ? "#7a8aa5" : "#0b1430" } });
  const src = { source: omt, "source-layer": "aeroway" } as const;
  add({ id: "gp-apron", type: "fill", ...src, minzoom: 11.5, filter: ["all", ["==", ["geometry-type"], "Polygon"], ["==", ["get", "class"], "apron"]], paint: { "fill-color": sat ? "rgba(0,0,0,0)" : light ? "rgba(120,130,150,.18)" : "rgba(140,160,200,.10)" } });
  add({ id: "gp-area", type: "fill", ...src, minzoom: 11, filter: ["all", ["==", ["geometry-type"], "Polygon"], ["in", ["get", "class"], ["literal", ["runway", "taxiway"]]]], paint: { "fill-color": sat ? "rgba(0,0,0,0)" : ["match", ["get", "class"], "runway", runwayColor, light ? "rgba(90,98,115,.35)" : "rgba(52,58,72,.75)"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.6, 14, 1] } });
  add({ id: "gp-taxiway-casing", type: "line", ...src, minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "taxiway"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "rgba(70,74,84,.28)" : "rgba(0,0,0,.45)", "line-opacity": sat ? 0.35 : 1, "line-width": sat ? ["interpolate", ["linear"], ["zoom"], 12, 1.2, 16, 3, 19, 5] : ["interpolate", ["exponential", 2], ["zoom"], 12, 1.4, 14, 3, 15, 5, 17, 22, 19, 92] } });
  add({ id: "gp-taxiway", type: "line", ...src, minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "taxiway"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "#D9A21B" : kind === "satellite" ? "#F5C542" : "#C9A03A", "line-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 15, 0.95], "line-width": sat ? ["interpolate", ["linear"], ["zoom"], 12, 0.6, 16, 1.6, 19, 3] : ["interpolate", ["exponential", 2], ["zoom"], 12, 0.6, 14, 1.4, 15, 2.6, 17, 16, 19, 80] } });
  add({ id: "gp-runway", type: "line", ...src, minzoom: 8, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "runway"]], layout: { "line-cap": "butt" }, paint: { "line-color": sat ? "#3a3f4a" : runwayColor, "line-opacity": sat ? ["interpolate", ["linear"], ["zoom"], 8, 0.9, 11, 0.7, 12.5, 0] : 1, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 8, 2, 11, 3.5, 13, 7, 14, 11, 15, 18, 17, 56, 19, 215] } });
  add({ id: "gp-runway-cl", type: "line", ...src, minzoom: 13, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "runway"]], paint: { "line-color": "#ffffff", "line-opacity": sat ? 0 : 0.9, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 17, 2.5, 19, 7], "line-dasharray": [6, 5] } });
  add({ id: "gp-gate", type: "circle", ...src, minzoom: 15, filter: ["all", ["==", ["geometry-type"], "Point"], ["==", ["get", "class"], "gate"]], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 15, 1.8, 18, 4.5], "circle-color": light ? "#8E8E93" : "#AEAEB2", "circle-stroke-color": light ? "#FFFFFF" : "rgba(0,0,0,.6)", "circle-stroke-width": 1 } });
  // Labels on top of everything.
  add({ id: "gp-taxiway-label", type: "symbol", ...src, minzoom: 14.5, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "taxiway"], ["has", "ref"]], layout: { "symbol-placement": "line", "symbol-spacing": 260, "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 14.5, 11, 18, 17], "text-keep-upright": true }, paint: { "text-color": "#111111", "text-halo-color": "#F5C542", "text-halo-width": 3 } }, false);
  add({ id: "gp-runway-label", type: "symbol", ...src, minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "class"], "runway"], ["has", "ref"]], layout: { "symbol-placement": "line-center", "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 12, 11, 16, 18], "text-letter-spacing": 0.08, "text-keep-upright": true }, paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,.85)", "text-halo-width": 2 } }, false);
  add({ id: "gp-gate-label", type: "symbol", ...src, minzoom: 16, filter: ["all", ["==", ["geometry-type"], "Point"], ["==", ["get", "class"], "gate"], ["has", "ref"]], layout: { "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.1] }, paint: { "text-color": "#DFFBE6", "text-halo-color": "rgba(0,30,10,.85)", "text-halo-width": 1.6 } }, false);
  add({ id: "gp-airport-name", type: "symbol", source: omt, "source-layer": "aerodrome_label", minzoom: 7, maxzoom: 14, layout: { "text-field": ["format", ["coalesce", ["get", "icao"], ["get", "iata"], ""], { "font-scale": 1.05 }, "\n", {}, ["coalesce", ["get", "name:en"], ["get", "name"]], { "font-scale": 0.8 }], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-max-width": 9, "text-allow-overlap": false }, paint: { "text-color": light ? "#1b2a4a" : "#EAF2FF", "text-halo-color": light ? "rgba(255,255,255,.9)" : "rgba(0,8,24,.85)", "text-halo-width": 1.6 } }, false);
}

function empty() {
  return { type: "FeatureCollection" as const, features: [] };
}
function multi(lines: number[][][]) {
  return { type: "Feature" as const, properties: {}, geometry: { type: "MultiLineString" as const, coordinates: lines } };
}
/** Altitude colours, the way flight trackers draw them: amber on the ground, through yellow, green and cyan, to blue and violet up high. */
const ALT_STOPS: Array<[number, string]> = [[0, "#FFB020"], [3000, "#F7E04B"], [10000, "#4ADE80"], [20000, "#22D3EE"], [30000, "#3B82F6"], [40000, "#A855F7"]];
function altColor(ft: number): string {
  const a = Math.max(0, ft);
  for (let i = 1; i < ALT_STOPS.length; i++) {
    const [h, c] = ALT_STOPS[i]!, [l, d] = ALT_STOPS[i - 1]!;
    if (a <= h) { const k = (a - l) / (h - l); return mix(d, c, k); }
  }
  return ALT_STOPS.at(-1)![1];
}
function mix(a: string, b: string, k: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i]! - v) * k)).join(",")})`;
}
/** A line-gradient along the trail: one colour stop per stretch, by the altitude flown there. */
function altGradient(pts: Array<{ lon: number; lat: number; alt: number }>): unknown[] {
  if (pts.length < 2) return ["interpolate", ["linear"], ["line-progress"], 0, "#0A84FF", 1, "#0A84FF"];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, k = Math.cos((a.lat * Math.PI) / 180);
    cum.push(cum[i - 1]! + Math.hypot((b.lon - a.lon) * k, b.lat - a.lat));
  }
  const total = cum.at(-1)! || 1;
  const N = Math.min(48, pts.length);
  const expr: unknown[] = ["interpolate", ["linear"], ["line-progress"]];
  let j = 0, lastF = -1;
  for (let s = 0; s < N; s++) {
    const f = s / (N - 1), d = f * total;
    while (j < cum.length - 2 && cum[j + 1]! < d) j++;
    const seg = cum[j + 1]! - cum[j]! || 1, r = Math.min(1, Math.max(0, (d - cum[j]!) / seg));
    const alt = pts[j]!.alt + (pts[j + 1]!.alt - pts[j]!.alt) * r;
    if (f <= lastF) continue;
    expr.push(f, altColor(alt)); lastF = f;
  }
  return expr;
}
/** The trail as drawn: corners smoothed (Chaikin), joined to where the aircraft is now, plus its altitude gradient. */
function trailDisplay(trail: TrailPoint[], ac: { lon: number; lat: number; alt: number | null } | null): { coords: number[][]; gradient: unknown[] } {
  let pts = trail.map((p) => ({ lon: p.lon, lat: p.lat, alt: p.alt }));
  if (ac && pts.length) {
    const last = pts.at(-1)!;
    if (Math.abs(last.lon - ac.lon) + Math.abs(last.lat - ac.lat) > 1e-5) pts.push({ lon: ac.lon, lat: ac.lat, alt: ac.alt ?? last.alt });
  }
  // Long trails: thin evenly before smoothing so the line stays light to draw.
  if (pts.length > 2500) { const k = Math.ceil(pts.length / 2500); pts = pts.filter((_, i) => i % k === 0 || i === pts.length - 1); }
  if (pts.length > 2) {
    const sm = [pts[0]!];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      // Don't round off big jumps (a slew or a gap in the recording).
      if (Math.abs(a.lon - b.lon) + Math.abs(a.lat - b.lat) > 0.6) { sm.push(b); continue; }
      sm.push({ lon: a.lon * 0.75 + b.lon * 0.25, lat: a.lat * 0.75 + b.lat * 0.25, alt: a.alt * 0.75 + b.alt * 0.25 });
      sm.push({ lon: a.lon * 0.25 + b.lon * 0.75, lat: a.lat * 0.25 + b.lat * 0.75, alt: a.alt * 0.25 + b.alt * 0.75 });
    }
    sm.push(pts.at(-1)!);
    pts = sm;
  }
  return { coords: pts.map((p) => [p.lon, p.lat]), gradient: altGradient(pts) };
}

function line(coords: number[][]) {
  return { type: "FeatureCollection" as const, features: coords.length > 1 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: coords } }] : [] };
}
/** One colour per network so you can tell them apart at a glance. */
export const NET_COLOR: Record<string, string> = { vatsim: "#30D158", ivao: "#64D2FF", sayintentions: "#FF9F0A", sim: "#D9A4FF", crew: "#FFD60A" };

/** Top-down narrow-body airliner, nose up, in a 48x48 box. */
export const AIRLINER_PATH = "M24 2C26 2 26.8 4.6 26.8 8L26.8 18.2L45.5 27.6L45.5 30.4L26.8 25.8L26.6 37.4L34 42.1L34 44.2L25.3 42.3L24 46L22.7 42.3L14 44.2L14 42.1L21.4 37.4L21.2 25.8L2.5 30.4L2.5 27.6L21.2 18.2L21.2 8C21.2 4.6 22 2 24 2Z";
const ENGINES = "M31 20.6h3.4v6.6H31zM13.6 20.6H17v6.6h-3.4z";

function trafficIcon(fill: string): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.translate(32, 32); g.scale(1.25, 1.25); g.translate(-24, -24);
  const body = new Path2D(AIRLINER_PATH), eng = new Path2D(ENGINES);
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 3; g.shadowOffsetY = 1;
  g.fillStyle = fill; g.fill(body);
  g.shadowColor = "transparent";
  g.lineWidth = 1.2; g.strokeStyle = "rgba(5,11,25,.85)"; g.stroke(body);
  g.fillStyle = "rgba(5,11,25,.55)"; g.fill(eng);
  // Fuselage highlight, for a bit of depth.
  const hl = g.createLinearGradient(21, 0, 27, 0);
  hl.addColorStop(0, "rgba(255,255,255,0)"); hl.addColorStop(0.5, "rgba(255,255,255,.45)"); hl.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = hl; g.fillRect(22.5, 5, 3, 33);
  return g.getImageData(0, 0, 64, 64);
}

/** The taxi route as GeoJSON (points come as [lat, lon]). */
function taxiGeo(pts: Array<[number, number]> | null | undefined) {
  return { type: "FeatureCollection", features: pts && pts.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map(([la, lo]) => [lo, la]) } }] : [] };
}
