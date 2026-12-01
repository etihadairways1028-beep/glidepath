import { describe, expect, it } from "vitest";
import { parsePln, toPln, worldPosition, plnFileName } from "../src/pln";

describe("writing .PLN files", () => {
  it("writes positions the way the world map does, and reads them back", () => {
    const s = worldPosition(51.4706, -0.4619, 83);
    expect(s).toMatch(/^N51° 28' \d+\.\d\d",W0° 27' \d+\.\d\d",\+000083\.00$/);
  });
  it("round-trips a SimBrief-style plan through the parser", () => {
    const plan = parsePln(`<?xml version="1.0"?><SimBase.Document><FlightPlan.FlightPlan><CruisingAlt>36000</CruisingAlt><DepartureID>EGLL</DepartureID><DestinationID>EHAM</DestinationID>
      <ATCWaypoint id="EGLL"><ATCWaypointType>Airport</ATCWaypointType><WorldPosition>N51° 28' 13.10",W0° 27' 40.98",+000083.00</WorldPosition></ATCWaypoint>
      <ATCWaypoint id="BPK"><ATCWaypointType>VOR</ATCWaypointType><WorldPosition>N51° 44' 59.00",W0° 6' 25.00",+000000.00</WorldPosition><DepartureFP>BPK7G</DepartureFP></ATCWaypoint>
      <ATCWaypoint id="REDFA"><ATCWaypointType>Intersection</ATCWaypointType><WorldPosition>N51° 54' 0.00",E2° 30' 0.00",+000000.00</WorldPosition><ATCAirway>L980</ATCAirway></ATCWaypoint>
      <ATCWaypoint id="EHAM"><ATCWaypointType>Airport</ATCWaypointType><WorldPosition>N52° 18' 29.00",E4° 45' 50.00",-000011.00</WorldPosition></ATCWaypoint>
      </FlightPlan.FlightPlan></SimBase.Document>`);
    const out = toPln({ ...plan, callsign: "GLD1" });
    const back = parsePln(out);
    expect(back.origin.icao).toBe("EGLL");
    expect(back.destination.icao).toBe("EHAM");
    expect(back.cruiseAltitudeFt).toBe(36000);
    expect(back.fixes.map((f) => f.ident)).toEqual(["BPK", "REDFA"]);
    expect(back.fixes[0]!.lat).toBeCloseTo(plan.fixes[0]!.lat, 4);
    expect(back.sid).toBe("BPK7G");
    expect(out).toContain("<ATCAirway>L980</ATCAirway>");
    expect(out).toContain("GLD1");
    expect(plnFileName(plan)).toBe("EGLL-EHAM.pln");
  });
  it("escapes names", () => {
    const plan = parsePln(`<FlightPlan.FlightPlan><DepartureID>AAAA</DepartureID><DestinationID>BBBB</DestinationID><ATCWaypoint id="AAAA"><WorldPosition>N1° 0' 0",E1° 0' 0",+0</WorldPosition></ATCWaypoint><ATCWaypoint id="BBBB"><WorldPosition>N2° 0' 0",E2° 0' 0",+0</WorldPosition></ATCWaypoint></FlightPlan.FlightPlan>`);
    expect(toPln({ ...plan, origin: { ...plan.origin, name: "A & B <x>" } })).toContain("A &amp; B &lt;x&gt;");
  });
});
