import { describe, expect, it } from "vitest";
import { matchApproach } from "../src/data/fmsSync";

describe("MCDU approach names", () => {
  const list = ["ILS 23R", "ILS 05L", "RNAV Z 23R", "RNAV Y 23R", "VOR/DME 23R", "LOC 23L"];
  it("matches the sim's names", () => {
    expect(matchApproach("ILS23R", list)).toBe("ILS 23R");
    expect(matchApproach("RNV23R-Y", list)).toBe("RNAV Y 23R");
    expect(matchApproach("RNAV23R", list)).toBe("RNAV Z 23R");
    expect(matchApproach("LOC23L", list)).toBe("LOC 23L");
  });
  it("keeps the MCDU's name when the sim's list isn't known", () => {
    expect(matchApproach("ILS27L", [])).toBe("ILS27L");
  });
});
