import { describe, expect, it } from "vitest";
import { thin, toGpx, toKml, trackFileName } from "../src/data/trackExport";
import { writeFileSync } from "node:fs";

const f = { startedAt: Date.UTC(2026, 11, 1), departureIcao: "EGLL", arrivalIcao: "EHAM", callsign: "GLD1 <test>", aircraft: { title: "A320neo", icaoType: "A20N" }, distanceNm: 200, maxAltitudeFt: 36000, wheelsDownAt: Date.UTC(2026, 11, 1, 1), landings: [{ touchdownVsFpm: -142, grade: "A" }] } as never;
const trail = Array.from({ length: 100 }, (_, i) => ({ t: Date.UTC(2026, 11, 1) + i * 36_000, lat: 51.47 + i * 0.008, lon: -0.46 + i * 0.05, alt: Math.min(36000, i * 800), gs: 300 }));

describe("track export", () => {
  it("writes KML with real altitudes in metres and escapes names", () => {
    const k = toKml(f, trail);
    expect(k).toContain("<altitudeMode>absolute</altitudeMode>");
    expect(k).toContain("-0.460000,51.470000,0");
    expect(k).toContain(`${Math.round(36000 * 0.3048)}`);
    expect(k).toContain("GLD1 &lt;test&gt;");
    expect(k).toContain("Touchdown 142 fpm");
    writeFileSync("/tmp/test-track.kml", k);
  });
  it("writes GPX with times", () => {
    const g = toGpx(f, trail);
    expect((g.match(/<trkpt /g) ?? []).length).toBe(100);
    expect(g).toContain("<time>2026-12-01T00:00:00Z</time>");
    writeFileSync("/tmp/test-track.gpx", g);
  });
  it("thins long tracks but keeps the last point", () => {
    const long = Array.from({ length: 9001 }, (_, i) => ({ ...trail[0]!, t: i }));
    const t = thin(long, 4000);
    expect(t.length).toBeLessThanOrEqual(4001);
    expect(t.at(-1)!.t).toBe(9000);
    expect(trackFileName(f, "kml")).toBe("glidepath-EGLL-EHAM-2026-12-01.kml");
  });
});
