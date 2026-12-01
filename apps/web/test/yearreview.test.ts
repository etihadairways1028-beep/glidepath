import { describe, expect, it } from "vitest";
import { aroundWorld, yearStats } from "../src/data/yearReview";

const fl = (o: Record<string, unknown>) => ({ status: "completed", startedAt: 0, offBlockAt: null, onBlockAt: null, endedAt: null, wheelsUpAt: null, distanceNm: 0, landings: [], aircraft: null, simulator: { source: "simconnect" }, departureIcao: null, arrivalIcao: null, ...o }) as never;
const t = (m: number, d: number, h = 12) => new Date(2026, m, d, h).getTime();

describe("year in review", () => {
  const flights = [
    fl({ offBlockAt: t(2, 1), onBlockAt: t(2, 1) + 90 * 60_000, distanceNm: 400, departureIcao: "EGLL", arrivalIcao: "EHAM", aircraft: { icaoType: "A20N" }, landings: [{ score: 88, grade: "A", touchdownVsFpm: -150 }] }),
    fl({ offBlockAt: t(2, 9, 23), wheelsUpAt: t(2, 9, 23), onBlockAt: t(2, 9, 23) + 420 * 60_000, distanceNm: 3000, departureIcao: "EHAM", arrivalIcao: "KJFK", aircraft: { icaoType: "B789" }, landings: [{ score: 96, grade: "A+", touchdownVsFpm: -95 }] }),
    fl({ offBlockAt: t(6, 2), onBlockAt: t(6, 2) + 60 * 60_000, distanceNm: 200, departureIcao: "KJFK", arrivalIcao: "KBOS", aircraft: { icaoType: "A20N" } }),
    fl({ offBlockAt: new Date(2025, 5, 1).getTime(), distanceNm: 999 }),
    fl({ offBlockAt: t(1, 1), simulator: { source: "replay" }, distanceNm: 999 }),
    fl({ offBlockAt: t(1, 1), status: "active" }),
  ];
  it("adds up only this year's finished, real flights", () => {
    const s = yearStats(flights, 2026);
    expect(s.flights).toBe(3);
    expect(s.nm).toBe(3600);
    expect(s.hours).toBe(9.5);
    expect(s.airports).toBe(4);
    expect(s.topAircraft).toEqual({ name: "A20N", flights: 2 });
    expect(s.longest).toMatchObject({ dep: "EHAM", arr: "KJFK", minutes: 420 });
    expect(s.best).toMatchObject({ fpm: 95, grade: "A+", score: 96 });
    expect(s.busiestMonth).toEqual({ month: 2, flights: 2 });
    expect(s.aPlus).toBe(1);
    expect(s.nightFlights).toBe(1);
  });
  it("knows the world is 21,639 nm round", () => { expect(aroundWorld(21_639)).toBe(1); });
});
