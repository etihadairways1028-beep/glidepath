import { describe, expect, it } from "vitest";
import { crewFlight, eventBoard, normCode, suggestedEvent, weekRange } from "../src/crews";

describe("crews", () => {
  it("reads codes the way people type them", () => {
    expect(normCode("ab3-k9z")).toBe("AB3K9Z");
    expect(normCode("abc")).toBeNull();
    expect(normCode(42)).toBeNull();
  });
  it("weeks start on Monday UTC", () => {
    const w = weekRange(Date.UTC(2026, 11, 3, 15)); // Thursday 3 Dec 2026
    expect(new Date(w.from).toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(w.to - w.from).toBe(7 * 86_400_000);
    expect(w.key).toBe("2026-W49");
    expect(weekRange(Date.UTC(2026, 10, 30, 0, 0, 1)).key).toBe("2026-W49");
  });
  it("suggests the same route all week for a crew", () => {
    expect(suggestedEvent("crew-1", "2026-W49")).toEqual(suggestedEvent("crew-1", "2026-W49"));
  });
  it("reduces a synced flight to what crewmates see, skipping replays", () => {
    const f = crewFlight(JSON.stringify({ callsign: "GLD1", departureIcao: "EGLL", arrivalIcao: "EHAM", offBlockAt: 1000, onBlockAt: 1000 + 65 * 60_000, aircraft: { icaoType: "A20N" }, landings: [{ score: 80, grade: "B", touchdownVsFpm: -210 }, { score: 95, grade: "A+", touchdownVsFpm: -90 }] }), "Sam", false)!;
    expect(f).toMatchObject({ dep: "EGLL", arr: "EHAM", minutes: 65, score: 95, grade: "A+", fpm: 90, pilot: "Sam" });
    expect(crewFlight(JSON.stringify({ simulator: { source: "replay" } }), "x", false)).toBeNull();
    expect(crewFlight("{bad", "x", false)).toBeNull();
  });
  it("ranks the event by best landing per pilot on the event route only", () => {
    const base = { callsign: null, aircraft: null, minutes: 60, grade: "A" };
    const board = eventBoard([
      { ...base, uid: "a", pilot: "A", dep: "EGLL", arr: "EHAM", at: 1, score: 90, fpm: 150 },
      { ...base, uid: "a", pilot: "A", dep: "EGLL", arr: "EHAM", at: 2, score: 94, fpm: 120 },
      { ...base, uid: "b", pilot: "B", dep: "EGLL", arr: "EHAM", at: 3, score: 94, fpm: 80 },
      { ...base, uid: "c", pilot: "C", dep: "EHAM", arr: "EGLL", at: 4, score: 100, fpm: 10 },
    ], "EGLL", "EHAM");
    expect(board.map((e) => [e.pilot, e.rank, e.score])).toEqual([["B", 1, 94], ["A", 2, 94]]);
  });
});

import { cleanMessage, onNetwork, rankFor } from "../src/crews";
describe("crew chat and airline mode", () => {
  it("ranks pilots by flights on the network", () => {
    expect(rankFor(0)).toEqual({ rank: "Cadet", next: "Second Officer", toNext: 5 });
    expect(rankFor(15).rank).toBe("First Officer");
    expect(rankFor(250)).toEqual({ rank: "Chief Pilot", next: null, toNext: null });
  });
  it("counts a route flown either way round", () => {
    const r = [{ dep: "OMDB", arr: "EGLL" }];
    expect(onNetwork({ dep: "EGLL", arr: "OMDB" }, r)).toBe(true);
    expect(onNetwork({ dep: "OMDB", arr: "EGLL" }, r)).toBe(true);
    expect(onNetwork({ dep: "OMDB", arr: "EDDF" }, r)).toBe(false);
    expect(onNetwork({ dep: null, arr: "EGLL" }, r)).toBe(false);
  });
  it("cleans chat messages", () => {
    expect(cleanMessage("  hi  ")).toBe("hi");
    expect(cleanMessage("   ")).toBeNull();
    expect(cleanMessage(5)).toBeNull();
    expect(cleanMessage("x".repeat(900))!.length).toBe(400);
    expect(cleanMessage("a\u0007b")).toBe("ab");
  });
});
