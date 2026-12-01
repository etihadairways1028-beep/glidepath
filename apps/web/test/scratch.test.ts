import { describe, expect, it } from "vitest";
import { parseFreq } from "../src/screens/Scratchpad";
import { fmtChrono, minutesPassed } from "../src/components/Chrono";

describe("scratchpad and chronometer", () => {
  it("reads frequencies the way pilots write them", () => {
    expect(parseFreq("121.8")).toBe(121.8);
    expect(parseFreq("121,80")).toBe(121.8);
    expect(parseFreq("1205")).toBe(120.5);
    expect(parseFreq("120.525")).toBe(120.525);
    expect(parseFreq("4721")).toBeNull();
    expect(parseFreq("abc")).toBeNull();
  });
  it("formats the chronometer", () => {
    expect(fmtChrono(0)).toBe("00:00.0");
    expect(fmtChrono(61_250)).toBe("01:01.2");
    expect(fmtChrono(3_725_000, false)).toBe("1:02:05");
  });
  it("calls each whole minute once", () => {
    expect(minutesPassed(59_000, 61_000)).toEqual([1]);
    expect(minutesPassed(61_000, 62_000)).toEqual([]);
    expect(minutesPassed(10_000, 130_000)).toEqual([1, 2]);
  });
});
