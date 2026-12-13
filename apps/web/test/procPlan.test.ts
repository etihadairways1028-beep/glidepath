import { describe, expect, it } from "vitest";
import type { FlightPlan } from "@glidepath/protocol";
import { applyProcs, legsFor } from "../src/data/procPlan";
import type { SidStar } from "../src/components/ProcChart";

const fx = (ident: string, lat: number, lon: number, proc: "sid" | "star" | null = null) => ({ ident, lat, lon, altitudeFt: null, proc });
const plan = {
  source: "simbrief", ofpId: null, callsign: null, flightNumber: null, airline: null, aircraftIcao: null, registration: null,
  origin: { icao: "EGLL", name: null, runway: "27R", lat: 51.47, lon: -0.46, elevationFt: 83 },
  destination: { icao: "EGCC", name: null, runway: "23R", lat: 53.35, lon: -2.27, elevationFt: 257 },
  alternate: null, route: "BPK7G BPK UN601 TNT", sid: "BPK7G", star: "MIRSI1R",
  fixes: [fx("D138B", 51.4, -0.3, "sid"), fx("BPK", 51.75, -0.1, "sid"), fx("TOTVO", 52.0, -0.5), fx("DTY", 52.18, -1.11), fx("TNT", 53.05, -1.67), fx("TC", 53.1, -1.8), fx("LAKEY", 53.2, -2.0, "star"), fx("MIRSI", 53.3, -2.1, "star")],
  cruiseAltitudeFt: 24000, distanceNm: 160, scheduledOut: null, scheduledOff: null, scheduledOn: null, scheduledIn: null, blockTimeS: null, airTimeS: null,
  originUtcOffsetH: null, destinationUtcOffsetH: null,
} as unknown as FlightPlan;

const leg = (ident: string, lat: number, lon: number, altFt: number | null = null) => ({ ident, lat, lon, altFt });
const egll: SidStar[] = [{
  name: "UMLAT1G", kind: "sid", holds: [],
  runways: [{ runway: "RW27R", legs: [leg("RW27R", 51.46, -0.43), leg("D274K", 51.47, -0.6, 3000)] }, { runway: "RW09L", legs: [leg("D090A", 51.47, -0.3)] }],
  common: [leg("UMLAT", 51.9, -0.8, 6000), leg("DTY", 52.18, -1.11)], enroute: [],
}];
const egcc: SidStar[] = [{
  name: "ROSUN1S", kind: "star", holds: [],
  runways: [{ runway: "RW23R", legs: [leg("ROSUN", 53.3, -2.0, 7000)] }],
  common: [leg("TNT", 53.05, -1.67, 9000)], enroute: [{ name: "NOTGO", legs: [leg("NOTGO", 52.9, -1.5)] }],
}];

describe("legs for a chosen procedure", () => {
  it("takes the runway part, then the common part, without the runway itself", () => {
    const l = legsFor(egll, "sid", "UMLAT1G", "27R")!;
    expect(l.fixes.map((f) => f.ident)).toEqual(["D274K", "UMLAT", "DTY"]);
    expect(l.fixes[0]).toMatchObject({ proc: "sid", via: "UMLAT1G", altitudeFt: 3000 });
  });
  it("puts a STAR's transition first", () => {
    expect(legsFor(egcc, "star", "ROSUN1S", "23R", "NOTGO")!.fixes.map((f) => f.ident)).toEqual(["NOTGO", "TNT", "ROSUN"]);
  });
  it("is nothing for a procedure the airport doesn't have", () => {
    expect(legsFor(egll, "sid", "NOPE1A", "27R")).toBeUndefined();
  });
});

describe("swapping the plan's SID and STAR", () => {
  it("replaces the old SID and drops the en-route waypoints the new one covers", () => {
    const sid = legsFor(egll, "sid", "UMLAT1G", "27R")!;
    const p = applyProcs(plan, { dep: "EGLL", arr: "EGCC", depRunway: "27R", sid });
    expect(p.sid).toBe("UMLAT1G");
    expect(p.fixes.map((f) => f.ident)).toEqual(["D274K", "UMLAT", "DTY", "TNT", "TC", "LAKEY", "MIRSI"]);
    expect(p.fixes.some((f) => f.ident === "BPK" || f.ident === "D138B")).toBe(false);
  });
  it("replaces the old STAR and drops the en-route waypoints the new one starts from", () => {
    const star = legsFor(egcc, "star", "ROSUN1S", "23R")!;
    const p = applyProcs(plan, { dep: "EGLL", arr: "EGCC", arrRunway: "23R", star });
    expect(p.star).toBe("ROSUN1S");
    expect(p.fixes.map((f) => f.ident)).toEqual(["D138B", "BPK", "TOTVO", "DTY", "TNT", "ROSUN"]);
  });
  it("leaves the plan alone when the choice is what it already has, or for other airports", () => {
    const same = { name: "BPK7G", fixes: plan.fixes.filter((f) => f.proc === "sid") };
    expect(applyProcs(plan, { dep: "EGLL", arr: "EGCC", depRunway: "27R", sid: same })).toBe(plan);
    expect(applyProcs(plan, { dep: "EGKK", arr: "EGCC", sid: legsFor(egll, "sid", "UMLAT1G", "27R") })).toBe(plan);
  });
  it("swaps the SID when only the runway changed", () => {
    const sid = legsFor(egll, "sid", "UMLAT1G", "09L")!;
    const p = applyProcs({ ...plan, sid: "UMLAT1G" }, { dep: "EGLL", arr: "EGCC", depRunway: "09L", sid });
    expect(p.origin.runway).toBe("09L");
    expect(p.fixes[0]!.ident).toBe("D090A");
  });
});
