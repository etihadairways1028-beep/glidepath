/**
 * A flight's track as files other apps open: KML for Google Earth (a 3D line at the real altitude,
 * with a curtain down to the ground) and GPX for maps and flight-log sites. Built from the track
 * the app recorded, nothing invented.
 */
import type { FlightSummary } from "@glidepath/protocol";
import type { TrailPoint } from "./store";

const FT_TO_M = 0.3048;
const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
const route = (f: FlightSummary) => `${f.departureIcao ?? "?"} to ${f.arrivalIcao ?? "?"}`;
export const trackFileName = (f: FlightSummary, ext: string) => `glidepath-${(f.departureIcao ?? "dep")}-${(f.arrivalIcao ?? "arr")}-${new Date(f.startedAt).toISOString().slice(0, 10)}.${ext}`.replace(/[^A-Za-z0-9.-]/g, "");

/** Fewer points for long flights (Google Earth is happy with a few thousand). */
export function thin(t: TrailPoint[], max = 4000): TrailPoint[] {
  if (t.length <= max) return t;
  const step = Math.ceil(t.length / max);
  return t.filter((_, i) => i % step === 0 || i === t.length - 1);
}

export function toKml(f: FlightSummary, trail: TrailPoint[]): string {
  const pts = thin(trail);
  const coords = pts.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},${Math.round(p.alt * FT_TO_M)}`).join(" ");
  const l = f.landings.at(-1);
  const name = `${route(f)}${f.callsign ? ` (${f.callsign})` : ""}`;
  const desc = [f.aircraft?.title ?? f.aircraft?.icaoType, `${Math.round(f.distanceNm)} nm`, f.maxAltitudeFt ? `max ${Math.round(f.maxAltitudeFt).toLocaleString("en-US")} ft` : null, l ? `landing ${Math.round(Math.abs(l.touchdownVsFpm ?? 0))} fpm${l.grade ? `, ${l.grade}` : ""}` : null].filter(Boolean).join(" · ");
  const pin = (n: string, p: TrailPoint, style: string) => `    <Placemark><name>${x(n)}</name><styleUrl>#${style}</styleUrl><Point><altitudeMode>absolute</altitudeMode><coordinates>${p.lon.toFixed(6)},${p.lat.toFixed(6)},${Math.round(p.alt * FT_TO_M)}</coordinates></Point></Placemark>\n`;
  const first = pts[0], last = pts.at(-1);
  // Where the wheels touched: the recorded point closest in time to touchdown.
  const tdAt = f.wheelsDownAt;
  const td = tdAt ? pts.reduce((b, p) => (Math.abs(p.t - tdAt) < Math.abs(b.t - tdAt) ? p : b), pts[0]!) : null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${x(name)}</name>
    <description>${x(`${desc}. Recorded by Glidepath.`)}</description>
    <Style id="track"><LineStyle><color>ffffb44c</color><width>4</width></LineStyle><PolyStyle><color>4dffb44c</color></PolyStyle></Style>
    <Style id="apt"><IconStyle><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/airports.png</href></Icon></IconStyle></Style>
    <Style id="td"><IconStyle><scale>1</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/grn-circle.png</href></Icon></IconStyle></Style>
    <Placemark>
      <name>${x(name)}</name>
      <styleUrl>#track</styleUrl>
      <LineString><extrude>1</extrude><tessellate>1</tessellate><altitudeMode>absolute</altitudeMode><coordinates>${coords}</coordinates></LineString>
    </Placemark>
${first ? pin(f.departureIcao ?? "Departure", first, "apt") : ""}${last ? pin(f.arrivalIcao ?? "Arrival", last, "apt") : ""}${td && l ? pin(`Touchdown ${Math.round(Math.abs(l.touchdownVsFpm ?? 0))} fpm`, td, "td") : ""}  </Document>
</kml>
`;
}

export function toGpx(f: FlightSummary, trail: TrailPoint[]): string {
  const pts = thin(trail, 10_000);
  const name = `${route(f)}${f.callsign ? ` (${f.callsign})` : ""}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Glidepath" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${x(name)}</name><time>${iso(f.startedAt)}</time></metadata>
  <trk><name>${x(name)}</name><type>flight</type><trkseg>
${pts.map((p) => `    <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${(p.alt * FT_TO_M).toFixed(1)}</ele><time>${iso(p.t)}</time></trkpt>`).join("\n")}
  </trkseg></trk>
</gpx>
`;
}

export function download(name: string, body: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
