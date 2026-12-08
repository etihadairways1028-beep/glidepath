/**
 * Glidepath's own street map, drawn from OpenFreeMap vector tiles
 * (OpenMapTiles schema). Soft, quiet colours in the spirit of Apple Maps:
 * warm land, clear blue water, white streets, gentle greens, and labels
 * that stay readable without shouting. One palette for light, one for dark.
 */
import type { StyleSpecification, ExpressionSpecification } from "maplibre-gl";

export const OFM = "https://tiles.openfreemap.org";
export const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

interface Palette {
  land: string; water: string; waterLine: string; waterText: string;
  park: string; wood: string; grass: string; farmland: string; sand: string; ice: string;
  residential: string; industrial: string; commercial: string; hospital: string; school: string; airportArea: string;
  building: string; buildingEdge: string;
  motorway: string; motorwayCase: string; trunk: string; trunkCase: string; road: string; roadCase: string; minor: string; minorCase: string; path: string; rail: string;
  border: string; stateBorder: string;
  text: string; textSoft: string; halo: string; roadText: string; cityText: string;
}

// Day: the same chart in daylight. Pale blue-grey land, clear blue sea, soft greens, white roads.
const LIGHT: Palette = {
  land: "#EEF2F7", water: "#A8CBEE", waterLine: "#8DB8E6", waterText: "#3A73AD",
  park: "#D8E9DE", wood: "#CFE3D6", grass: "#DCEDE2", farmland: "#E8EDF2", sand: "#EFEBDD", ice: "#FFFFFF",
  residential: "#E7ECF3", industrial: "#E6E7F0", commercial: "#ECE9EF", hospital: "#F2E3E6", school: "#EDEADF", airportArea: "#E1E6F0",
  building: "#DCE2EB", buildingEdge: "#C9D2DF",
  motorway: "#F6D48E", motorwayCase: "#D9B36A", trunk: "#FBE4B4", trunkCase: "#D9C08E", road: "#FFFFFF", roadCase: "#CDD5E1", minor: "#FFFFFF", minorCase: "#D8DEE8", path: "#C8D0DC", rail: "#BEC6D3",
  border: "#8F9BB8", stateBorder: "#BCC5D8",
  text: "#33405A", textSoft: "#66738C", halo: "rgba(255,255,255,0.92)", roadText: "#56627A", cityText: "#1A2236",
};

// Night: a deep-blue EFB map. Navy land, ink-blue sea, steel-blue roads, pale blue labels,
// so the magenta route, green trail and white aircraft stand out the way they do on a real nav display.
const DARK: Palette = {
  land: "#0F1B35", water: "#070F20", waterLine: "#1F3B68", waterText: "#5E85C0",
  park: "#11234A", wood: "#10213F", grass: "#122446", farmland: "#0F1C38", sand: "#1A2544", ice: "#1C2B4A",
  residential: "#13213F", industrial: "#152240", commercial: "#162342", hospital: "#1A2343", school: "#172443", airportArea: "#1A2B50",
  building: "#1D2D50", buildingEdge: "#2A4472",
  motorway: "#5A82C2", motorwayCase: "#1B2F55", trunk: "#4569A3", trunkCase: "#182A4A", road: "#2E4977", roadCase: "#122039", minor: "#263C63", minorCase: "#111E36", path: "#2B4068", rail: "#36527F",
  border: "#7393D4", stateBorder: "#3C578B",
  text: "#C9D8F2", textSoft: "#7F98C2", halo: "rgba(6,12,26,0.9)", roadText: "#9FB4D8", cityText: "#EEF4FF",
};

const name: ExpressionSpecification = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name"]];
/** A width in metres on the ground, as pixels at every zoom (true scale, about 45 deg latitude). */
const metres = (m: number, min = 0): ExpressionSpecification => {
  const at = (z: number) => Math.max(min, (m * 2 ** z) / 110_700);
  return ["interpolate", ["exponential", 2], ["zoom"], 8, at(8), 12, at(12), 15, at(15), 18, at(18), 22, at(22)] as unknown as ExpressionSpecification;
};
const zoomW = (stops: Array<[number, number]>): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.6], ["zoom"], ...stops.flat()] as unknown as ExpressionSpecification;
const cls = (...c: string[]): ExpressionSpecification => ["in", ["get", "class"], ["literal", c]];
const notTunnel: ExpressionSpecification = ["!=", ["get", "brunnel"], "tunnel"];

export function streetStyle(mode: "light" | "dark"): StyleSpecification {
  const p = mode === "light" ? LIGHT : DARK;
  const src = { source: "omt" } as const;
  return {
    version: 8,
    name: `glidepath-${mode}`,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: { omt: { type: "vector", url: `${OFM}/planet`, attribution: OFM_ATTR } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": p.land } },
      // Ground cover
      { id: "landcover-farm", type: "fill", ...src, "source-layer": "landcover", filter: cls("farmland"), paint: { "fill-color": p.farmland, "fill-opacity": 0.7 } },
      { id: "landcover-wood", type: "fill", ...src, "source-layer": "landcover", filter: cls("wood"), paint: { "fill-color": p.wood, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 10, 0.9] } },
      { id: "landcover-grass", type: "fill", ...src, "source-layer": "landcover", filter: cls("grass", "wetland"), paint: { "fill-color": p.grass, "fill-opacity": 0.8 } },
      { id: "landcover-sand", type: "fill", ...src, "source-layer": "landcover", filter: cls("sand"), paint: { "fill-color": p.sand } },
      { id: "landcover-ice", type: "fill", ...src, "source-layer": "landcover", filter: cls("ice", "glacier"), paint: { "fill-color": p.ice } },
      { id: "landuse-res", type: "fill", ...src, "source-layer": "landuse", minzoom: 9, filter: cls("residential", "suburb", "neighbourhood"), paint: { "fill-color": p.residential } },
      { id: "landuse-ind", type: "fill", ...src, "source-layer": "landuse", minzoom: 10, filter: cls("industrial", "railway", "garages"), paint: { "fill-color": p.industrial } },
      { id: "landuse-com", type: "fill", ...src, "source-layer": "landuse", minzoom: 10, filter: cls("commercial", "retail"), paint: { "fill-color": p.commercial } },
      { id: "landuse-hosp", type: "fill", ...src, "source-layer": "landuse", minzoom: 12, filter: cls("hospital"), paint: { "fill-color": p.hospital } },
      { id: "landuse-school", type: "fill", ...src, "source-layer": "landuse", minzoom: 12, filter: cls("school", "university", "college", "kindergarten"), paint: { "fill-color": p.school } },
      { id: "landuse-green", type: "fill", ...src, "source-layer": "landuse", minzoom: 10, filter: cls("cemetery", "stadium", "pitch", "playground"), paint: { "fill-color": p.grass } },
      { id: "park", type: "fill", ...src, "source-layer": "park", paint: { "fill-color": p.park, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 9, 1] } },
      { id: "airport-area", type: "fill", ...src, "source-layer": "aeroway", minzoom: 9, filter: ["all", ["==", ["geometry-type"], "Polygon"], cls("aerodrome")], paint: { "fill-color": p.airportArea } },
      // Airports in detail: aprons, runways and taxiways from OpenStreetMap, with taxiway names.
      { id: "aeroway-apron", type: "fill", ...src, "source-layer": "aeroway", minzoom: 11, filter: ["all", ["==", ["geometry-type"], "Polygon"], cls("apron")], paint: { "fill-color": mode === "light" ? "#DADDE3" : "#2E323B" } },
      { id: "aeroway-area", type: "fill", ...src, "source-layer": "aeroway", minzoom: 10, filter: ["all", ["==", ["geometry-type"], "Polygon"], cls("runway", "taxiway")], paint: { "fill-color": mode === "light" ? "#7D838D" : "#14171C" } },
      { id: "aeroway-taxiway", type: "line", ...src, "source-layer": "aeroway", minzoom: 11, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("taxiway")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": mode === "light" ? "#8E949E" : "#262A31", "line-width": metres(23, 1) } },
      { id: "aeroway-taxiway-edge", type: "line", ...src, "source-layer": "aeroway", minzoom: 15, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("taxiway")], layout: { "line-join": "round" }, paint: { "line-color": mode === "light" ? "#F5C518" : "#C9A227", "line-opacity": 0.75, "line-gap-width": metres(21), "line-width": metres(0.6, 0.6) } },
      { id: "aeroway-runway", type: "line", ...src, "source-layer": "aeroway", minzoom: 9, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("runway")], paint: { "line-color": mode === "light" ? "#4F555E" : "#101317", "line-width": metres(45, 2) } },
      { id: "aeroway-runway-shoulder", type: "line", ...src, "source-layer": "aeroway", minzoom: 14, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("runway")], paint: { "line-color": "#FFFFFF", "line-opacity": 0.95, "line-gap-width": metres(42), "line-width": metres(0.9, 0.8) } },
      { id: "aeroway-runway-tdz", type: "line", ...src, "source-layer": "aeroway", minzoom: 15, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("runway")], paint: { "line-color": "#FFFFFF", "line-opacity": 0.85, "line-gap-width": metres(18), "line-width": metres(3, 1), "line-dasharray": [1, 6] } },
      { id: "aeroway-runway-centre", type: "line", ...src, "source-layer": "aeroway", minzoom: 13, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("runway")], paint: { "line-color": "#FFFFFF", "line-opacity": 0.95, "line-width": metres(0.9, 0.6), "line-dasharray": [30, 20] } },
      { id: "aeroway-taxiway-centre", type: "line", ...src, "source-layer": "aeroway", minzoom: 13.5, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("taxiway")], paint: { "line-color": "#F5C518", "line-width": metres(0.6, 0.7) } },
      { id: "aeroway-taxiway-name", type: "symbol", ...src, "source-layer": "aeroway", minzoom: 14, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("taxiway"), ["has", "ref"]], layout: { "symbol-placement": "line", "symbol-spacing": 260, "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-rotation-alignment": "viewport", "text-keep-upright": true, "icon-image": "gp-sign", "icon-text-fit": "both", "icon-text-fit-padding": [3, 6, 3, 6], "icon-rotation-alignment": "viewport" }, paint: { "text-color": "#111111" } },
      { id: "aeroway-runway-name", type: "symbol", ...src, "source-layer": "aeroway", minzoom: 12, filter: ["all", ["==", ["geometry-type"], "LineString"], cls("runway"), ["has", "ref"]], layout: { "symbol-placement": "line-center", "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-rotation-alignment": "viewport" }, paint: { "text-color": mode === "light" ? "#0B1220" : "#FFFFFF", "text-halo-color": mode === "light" ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.85)", "text-halo-width": 2 } },
      { id: "aeroway-gate", type: "symbol", ...src, "source-layer": "aeroway", minzoom: 15.5, filter: ["all", ["==", ["geometry-type"], "Point"], cls("gate", "parking_position"), ["has", "ref"]], layout: { "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": false }, paint: { "text-color": mode === "light" ? "#0A3D91" : "#9CC8FF", "text-halo-color": mode === "light" ? "#fff" : "#0B1220", "text-halo-width": 1.6 } },
      { id: "aeroway-helipad", type: "fill", ...src, "source-layer": "aeroway", minzoom: 14, filter: ["all", ["==", ["geometry-type"], "Polygon"], cls("helipad", "heliport")], paint: { "fill-color": mode === "light" ? "#B8BEC8" : "#22262E" } },
      // Water
      { id: "water", type: "fill", ...src, "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": p.water } },
      { id: "waterway", type: "line", ...src, "source-layer": "waterway", minzoom: 8, filter: notTunnel, layout: { "line-cap": "round" }, paint: { "line-color": p.waterLine, "line-width": zoomW([[8, 0.6], [12, 1.4], [16, 4]]) } },
      // Buildings
      { id: "building", type: "fill", ...src, "source-layer": "building", minzoom: 13, maxzoom: 14.8, paint: { "fill-color": p.building, "fill-outline-color": p.buildingEdge, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14, 1] } },
      // Real building heights from OpenStreetMap, raised when you zoom in (and in the 3D view).
      { id: "building-3d", type: "fill-extrusion", ...src, "source-layer": "building", minzoom: 14, paint: {
        // Coloured like the real thing: low houses in warm stone, taller blocks in cool glass and concrete.
        "fill-extrusion-color": mode === "light"
          ? ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6], 0, "#ECE6DC", 10, "#E4DDD1", 25, "#D9DEE6", 60, "#C7D3E3", 150, "#B4C6DE"]
          : ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6], 0, "#2C323C", 10, "#323944", 25, "#384254", 60, "#3F4C62", 150, "#4A5B78"],
        "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 15.2, ["coalesce", ["get", "render_height"], 6]],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.8, 0.95],
        "fill-extrusion-vertical-gradient": true,
      } },
      // How tall: tall buildings carry their height when you're close.
      { id: "building-height", type: "symbol", ...src, "source-layer": "building", minzoom: 16.4, filter: [">=", ["coalesce", ["get", "render_height"], 0], 25], layout: { "text-field": ["concat", ["to-string", ["round", ["get", "render_height"]]], " m"], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "symbol-placement": "point", "text-allow-overlap": false, "text-padding": 6 }, paint: { "text-color": mode === "light" ? "#3A4558" : "#C9D6EA", "text-halo-color": mode === "light" ? "rgba(255,255,255,.9)" : "rgba(10,14,22,.85)", "text-halo-width": 1.4 } },
      // Roads: casings first, then fills
      { id: "road-minor-case", type: "line", ...src, "source-layer": "transportation", minzoom: 13, filter: ["all", notTunnel, cls("minor", "service")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.minorCase, "line-width": zoomW([[13, 1.5], [16, 8], [18, 20]]) } },
      { id: "road-case", type: "line", ...src, "source-layer": "transportation", minzoom: 9, filter: ["all", notTunnel, cls("primary", "secondary", "tertiary")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.roadCase, "line-width": zoomW([[9, 1], [12, 3], [16, 14], [18, 30]]) } },
      { id: "road-trunk-case", type: "line", ...src, "source-layer": "transportation", minzoom: 6, filter: ["all", notTunnel, cls("trunk")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.trunkCase, "line-width": zoomW([[6, 1], [10, 3], [14, 9], [18, 34]]) } },
      { id: "road-motorway-case", type: "line", ...src, "source-layer": "transportation", minzoom: 5, filter: ["all", notTunnel, cls("motorway")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.motorwayCase, "line-width": zoomW([[5, 1], [10, 3.5], [14, 10], [18, 38]]) } },
      { id: "path", type: "line", ...src, "source-layer": "transportation", minzoom: 15, filter: cls("path", "track"), paint: { "line-color": p.path, "line-width": 1, "line-dasharray": [2, 1.5] } },
      { id: "rail", type: "line", ...src, "source-layer": "transportation", minzoom: 11, filter: ["all", notTunnel, cls("rail", "transit")], paint: { "line-color": p.rail, "line-width": zoomW([[11, 0.6], [16, 2]]) } },
      { id: "road-minor", type: "line", ...src, "source-layer": "transportation", minzoom: 13, filter: ["all", notTunnel, cls("minor", "service")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.minor, "line-width": zoomW([[13, 0.8], [16, 6], [18, 17]]) } },
      { id: "road", type: "line", ...src, "source-layer": "transportation", minzoom: 9, filter: ["all", notTunnel, cls("primary", "secondary", "tertiary")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.road, "line-width": zoomW([[9, 0.5], [12, 2], [16, 11], [18, 26]]) } },
      { id: "road-trunk", type: "line", ...src, "source-layer": "transportation", minzoom: 6, filter: ["all", notTunnel, cls("trunk")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.trunk, "line-width": zoomW([[6, 0.6], [10, 2], [14, 7], [18, 30]]) } },
      { id: "road-motorway", type: "line", ...src, "source-layer": "transportation", minzoom: 5, filter: ["all", notTunnel, cls("motorway")], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.motorway, "line-width": zoomW([[5, 0.6], [10, 2.4], [14, 8], [18, 34]]) } },
      // Borders
      { id: "border-state", type: "line", ...src, "source-layer": "boundary", minzoom: 4, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": p.stateBorder, "line-width": 0.8, "line-dasharray": [3, 2] } },
      { id: "border-country", type: "line", ...src, "source-layer": "boundary", filter: ["all", ["<=", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": p.border, "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.6, 8, 1.6] } },
      // Labels
      { id: "water-name", type: "symbol", ...src, "source-layer": "water_name", layout: { "text-field": name, "text-font": ["Noto Sans Italic"], "text-size": ["interpolate", ["linear"], ["zoom"], 3, 11, 10, 14], "text-letter-spacing": 0.08, "text-max-width": 8 }, paint: { "text-color": p.waterText, "text-halo-color": p.halo, "text-halo-width": 1 } },
      { id: "road-name", type: "symbol", ...src, "source-layer": "transportation_name", minzoom: 13, filter: cls("primary", "secondary", "tertiary", "minor", "trunk"), layout: { "symbol-placement": "line", "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 17, 13], "text-max-angle": 30 }, paint: { "text-color": p.roadText, "text-halo-color": p.halo, "text-halo-width": 1.4 } },
      { id: "place-small", type: "symbol", ...src, "source-layer": "place", minzoom: 11, filter: cls("suburb", "neighbourhood", "quarter", "village", "hamlet"), layout: { "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 15, 14], "text-max-width": 8 }, paint: { "text-color": p.textSoft, "text-halo-color": p.halo, "text-halo-width": 1.4 } },
      { id: "place-town", type: "symbol", ...src, "source-layer": "place", minzoom: 7, filter: cls("town"), layout: { "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 7, 11, 12, 15], "text-max-width": 8 }, paint: { "text-color": p.text, "text-halo-color": p.halo, "text-halo-width": 1.5 } },
      { id: "place-city", type: "symbol", ...src, "source-layer": "place", minzoom: 3, filter: cls("city"), layout: { "text-field": name, "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 8, 14, 12, 19], "text-max-width": 8 }, paint: { "text-color": p.cityText, "text-halo-color": p.halo, "text-halo-width": 1.6 } },
      { id: "place-state", type: "symbol", ...src, "source-layer": "place", minzoom: 4, maxzoom: 7, filter: cls("state"), layout: { "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": 11, "text-transform": "uppercase", "text-letter-spacing": 0.12, "text-max-width": 8 }, paint: { "text-color": p.textSoft, "text-halo-color": p.halo, "text-halo-width": 1.2 } },
      { id: "place-country", type: "symbol", ...src, "source-layer": "place", maxzoom: 7, filter: cls("country"), layout: { "text-field": name, "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 11, 6, 15], "text-max-width": 7 }, paint: { "text-color": p.text, "text-halo-color": p.halo, "text-halo-width": 1.6 } },
    ],
  };
}
