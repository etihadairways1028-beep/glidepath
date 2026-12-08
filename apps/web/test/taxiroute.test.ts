import { describe, expect, it } from "vitest";
import { taxiRoute, taxiToRunway, thresholdOf, type LayoutLike } from "../src/data/taxiRoute";

// A tiny airport: taxiway A runs east, B north to the apron; K is a long way round; one runway in the middle.
const p = (lat: number, lon: number): [number, number] => [lat, lon];
const L: LayoutLike = {
  lat: 51,
  paths: [
    { kind: "taxi", name: "A", a: p(51, 0), b: p(51, 0.002) },
    { kind: "taxi", name: "A", a: p(51, 0.002), b: p(51, 0.004) },
    { kind: "taxi", name: "B", a: p(51, 0.004), b: p(51.002, 0.004) },
    { kind: "parking", name: "", a: p(51.002, 0.004), b: p(51.0022, 0.0042) },
    { kind: "taxi", name: "K", a: p(51, 0), b: p(50.99, 0) },
    { kind: "taxi", name: "K", a: p(50.99, 0), b: p(50.99, 0.02) },
    { kind: "runway", name: "", a: p(51, 0.002), b: p(51.002, 0.002) },
    { kind: "closed", name: "Z", a: p(51, 0), b: p(51.0022, 0.0042) },
  ],
  parking: [{ p: p(51.0022, 0.0042), name: "12", kind: "gate" }, { p: p(40, 0), name: "far", kind: "gate" }],
};

describe("taxi route to gate", () => {
  it("follows taxiways by name to the gate, never the closed shortcut", () => {
    const r = taxiRoute(L, p(51, 0.0001), "12")!;
    expect(r.via).toEqual(["A", "B"]);
    expect(r.crossesRunway).toBe(false);
    expect(r.points.at(-1)).toEqual(p(51.0022, 0.0042));
    expect(r.lengthM).toBeGreaterThan(400);
    expect(r.lengthM).toBeLessThan(600);
  });
  it("returns nothing for an unknown gate, a gate off the network, or an aircraft far away", () => {
    expect(taxiRoute(L, p(51, 0), "99")).toBeNull();
    expect(taxiRoute(L, p(51, 0), "far")).toBeNull();
    expect(taxiRoute(L, p(52, 1), "12")).toBeNull();
  });
});

describe("taxi route out to the runway", () => {
  // The little north-south runway in the middle: 36 starts at its south end, where taxiway A meets it.
  const rw = { lat: 51.001, lon: 0.002, hdg: 0, lengthM: 222.6, ends: ["36", "18"] as [string, string] };
  const LR = { ...L, runways: [rw] };
  it("puts each threshold at the right end", () => {
    const t36 = thresholdOf(rw, "36")!, t18 = thresholdOf(rw, "18")!;
    expect(t36[0]).toBeCloseTo(51.0, 4); expect(t18[0]).toBeCloseTo(51.002, 4);
  });
  it("goes from the gate along the taxiways to the entry at the threshold, holding short there", () => {
    const r = taxiToRunway(LR, p(51.0022, 0.0042), "36")!;
    expect(r.via).toEqual(["B", "A"]);
    expect(r.entry[0]).toBeCloseTo(51.0, 4); expect(r.entry[1]).toBeCloseTo(0.002, 4);
    expect(r.crossesRunway).toBe(false);
  });
  it("returns nothing for a runway this airport doesn't have", () => {
    expect(taxiToRunway(LR, p(51.0022, 0.0042), "27")).toBeNull();
  });
});
