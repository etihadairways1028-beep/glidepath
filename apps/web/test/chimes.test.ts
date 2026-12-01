import { describe, expect, it } from "vitest";
import { chimeFor, type ChimeState } from "../src/data/chimes";

const s = (phase: ChimeState["phase"], altFt: number | null = 0, vsFpm: number | null = 0): ChimeState => ({ phase, altFt, vsFpm });
describe("cabin chimes", () => {
  it("chimes at the right moments, once each", () => {
    const said = new Set<string>();
    expect(chimeFor(s("TAXI_OUT"), s("TAKEOFF"), said)).toBe("double");
    expect(chimeFor(s("CLIMB", 9900, 2000), s("CLIMB", 10_050, 2000), said)).toBe("single");
    expect(chimeFor(s("CLIMB", 9900, 2000), s("CLIMB", 10_050, 2000), said)).toBeNull();
    expect(chimeFor(s("CRUISE", 36000), s("DESCENT", 35900, -1500), said)).toBe("double");
    expect(chimeFor(s("DESCENT", 10_100, -1800), s("DESCENT", 9_950, -1800), said)).toBe("single");
    expect(chimeFor(s("DESCENT", 4000, -900), s("APPROACH", 3900, -900), said)).toBe("single");
    expect(chimeFor(s("TAXI_IN"), s("COMPLETED"), said)).toBe("double");
    expect(chimeFor(s("CRUISE"), s("CRUISE"), said)).toBeNull();
  });
  it("starts fresh for the next flight", () => {
    const said = new Set<string>(["takeoff"]);
    chimeFor(s("COMPLETED"), s("PREFLIGHT"), said);
    expect(chimeFor(s("TAXI_OUT"), s("TAKEOFF"), said)).toBe("double");
  });
});
