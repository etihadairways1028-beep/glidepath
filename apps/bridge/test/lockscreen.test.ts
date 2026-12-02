import { describe, expect, it } from "vitest";
import { LockScreen, progressFor } from "../src/lockscreen";

const flight = {
  id: "f1", callsign: null, departureIcao: "EGLL", arrivalIcao: null, offBlockAt: 1000, onBlockAt: 1000 + 72 * 60000, landings: [{ touchdownVsFpm: -142, grade: "A" }],
  plan: { callsign: "GPD1", origin: { icao: "EGLL", runway: "27R" }, destination: { icao: "EGCC", lat: 53.3537, lon: -2.275, elevationFt: 257 } },
} as never;
const frame = (lat: number, lon: number, alt: number, gs: number, onGround = false) => ({ t: 0, position: { lat, lon, altMslFt: alt, onGround }, speed: { gsKt: gs } }) as never;

describe("flight on the lock screen", () => {
  it("says where the flight is: phase, level, speed, distance, landing time and top of descent", () => {
    const p = progressFor(flight, frame(51.5, -0.6, 35000, 450), "CRUISE", Date.UTC(2026, 11, 2, 10, 0))!;
    expect(p.title).toBe("GPD1 · EGLL → EGCC");
    expect(p.body).toMatch(/^Cruising at FL350, 450 kt · \d+ nm to EGCC · lands about 10:\d\dZ · TOD in/);
  });
  it("on the ground before take-off: taxiing and the runway", () => {
    expect(progressFor(flight, frame(51.47, -0.45, 80, 15, true), "TAXI_OUT")!.body).toBe("Taxiing out · runway 27R");
  });
  it("the last one says you arrived, with the landing and block time", () => {
    expect(progressFor(flight, null, "COMPLETED")!.body).toBe("Arrived at EGCC · 142 fpm, grade A · block 1h 12m");
  });
  it("sends on each new phase (not more than every ~3 min) and every 10 min; the arrival once", () => {
    const sent: string[] = []; const L = new LockScreen((_id, _t, body, final) => sent.push(final ? "END" : body.split(" ")[0]!));
    const at = (min: number) => min * 60000;
    L.frame(flight, frame(51.47, -0.45, 80, 15, true), "TAXI_OUT", at(4));     // first: send
    L.frame(flight, frame(51.47, -0.45, 300, 160), "TAKEOFF", at(5));          // too soon: waits
    L.frame(flight, frame(51.5, -0.6, 3000, 220), "CLIMB", at(7.5));           // >3 min since: send the new phase
    L.frame(flight, frame(52, -1, 35000, 450), "CRUISE", at(9));               // new phase, too soon
    L.frame(flight, frame(52, -1, 35000, 450), "CRUISE", at(11));              // now
    L.frame(flight, frame(52.5, -1.5, 35000, 450), "CRUISE", at(15));          // nothing new
    L.frame(flight, frame(52.9, -2, 35000, 450), "CRUISE", at(21.5));          // 10 min: refresh
    L.done(flight); L.done(flight);
    expect(sent).toEqual(["Taxiing", "Climbing", "Cruising", "Cruising", "END"]);
  });
});
